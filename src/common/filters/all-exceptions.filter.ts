import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Logger,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth/authenticated-user.js';
import { sendErrorResponse } from './error-response.js';

/** Statuses logged as security events (auth failures, denials, rate limits). */
const SECURITY_STATUSES: ReadonlySet<number> = new Set([
  HttpStatus.UNAUTHORIZED,
  HttpStatus.FORBIDDEN,
  HttpStatus.TOO_MANY_REQUESTS,
]);

/** Errors thrown by Express body-parser before Nest's router runs. */
interface BodyParserError {
  type: string;
  status: number;
}

const isBodyParserError = (error: unknown): error is BodyParserError =>
  typeof error === 'object' &&
  error !== null &&
  typeof (error as Partial<BodyParserError>).type === 'string' &&
  typeof (error as Partial<BodyParserError>).status === 'number';

const fromBodyParser = (error: BodyParserError): HttpException =>
  error.type === 'entity.too.large'
    ? new PayloadTooLargeException('Request body too large')
    : new BadRequestException('Malformed request body');

/**
 * Last line of defense for every error:
 * - HttpExceptions keep their status and their (already safe) message.
 * - Anything else becomes a generic 500. The stack and the original message
 *   go to the logs only, tied to the response by the request id, so stack
 *   traces, SQL and Prisma internals never reach the client.
 * - 401 / 403 / 429 are logged as security events.
 *
 * Known Prisma errors are handled first by PrismaExceptionFilter.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const request = host.switchToHttp().getRequest<AuthenticatedRequest>();
    const httpException = this.toHttpException(exception, request);
    const status = httpException.getStatus();

    if (SECURITY_STATUSES.has(status)) {
      this.logger.warn({
        msg: 'Security event',
        status,
        method: request.method,
        path: request.path,
        ip: request.ip,
        userId: request.user?.id ?? null,
      });
    }

    sendErrorResponse(host, httpException);
  }

  private toHttpException(exception: unknown, request: Request): HttpException {
    // The Express adapter wraps body-parser errors in an HttpException that
    // carries the parser's own message ("Unexpected token ..."): replace it.
    if (
      exception instanceof HttpException &&
      isBodyParserError(exception.cause)
    ) {
      return fromBodyParser(exception.cause);
    }
    if (exception instanceof HttpException) {
      if (exception.getStatus() >= 500) this.logUnexpected(exception, request);
      return exception;
    }
    if (isBodyParserError(exception)) return fromBodyParser(exception);

    this.logUnexpected(exception, request);
    return new InternalServerErrorException('Internal server error');
  }

  private logUnexpected(exception: unknown, request: Request): void {
    const error =
      exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(
      {
        msg: 'Unhandled exception',
        err: error,
        method: request.method,
        path: request.path,
      },
      error.stack,
    );
  }
}
