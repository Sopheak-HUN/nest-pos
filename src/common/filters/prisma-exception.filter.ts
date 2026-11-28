import {
  ArgumentsHost,
  Catch,
  ConflictException,
  ExceptionFilter,
  HttpException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { sendErrorResponse } from './error-response.js';

/**
 * Prisma error code -> HTTP exception. Messages are deliberately generic:
 * no table, column, constraint or SQL detail reaches the client.
 */
const PRISMA_ERROR_MAP: Readonly<Record<string, () => HttpException>> = {
  P2002: () => new ConflictException('Resource already exists'),
  P2025: () => new NotFoundException('Resource not found'),
  P2003: () => new ConflictException('Related resource constraint failed'),
  P2024: () => new ServiceUnavailableException('Database is busy, retry later'),
};

export const mapPrismaError = (
  error: Prisma.PrismaClientKnownRequestError,
): HttpException =>
  PRISMA_ERROR_MAP[error.code]?.() ??
  new InternalServerErrorException('Internal server error');

/** Translates known Prisma errors: P2002 -> 409, P2025 -> 404, others generic. */
@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter implements ExceptionFilter<Prisma.PrismaClientKnownRequestError> {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(
    exception: Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ): void {
    const mapped = mapPrismaError(exception);
    // Internal detail goes to logs only, never to the client.
    this.logger.warn({
      msg: 'Prisma error',
      code: exception.code,
      status: mapped.getStatus(),
    });
    sendErrorResponse(host, mapped);
  }
}
