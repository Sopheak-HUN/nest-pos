import type { ArgumentsHost, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ErrorResponseBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId?: string;
  timestamp: string;
  path: string;
}

const readMessage = (exception: HttpException): string | string[] => {
  const response = exception.getResponse();
  if (typeof response === 'string') return response;
  const { message } = response as { message?: unknown };
  const isStringArray =
    Array.isArray(message) && message.every((item) => typeof item === 'string');
  if (typeof message === 'string' || isStringArray)
    return message as string | string[];
  return exception.message;
};

const readErrorName = (exception: HttpException): string => {
  const response = exception.getResponse();
  const { error } = (typeof response === 'object' ? response : {}) as {
    error?: unknown;
  };
  return typeof error === 'string'
    ? error
    : exception.name.replace(/Exception$/, '');
};

/** Request id set by the logger middleware (pino-http) when present. */
const readRequestId = (request: Request): string | undefined => {
  const { id } = request as Request & { id?: unknown };
  return typeof id === 'string' ? id : undefined;
};

/**
 * Writes an HttpException as the API's single error shape. Only data the
 * exception was built with is sent: never stacks, SQL or driver details.
 */
export const sendErrorResponse = (
  host: ArgumentsHost,
  exception: HttpException,
): void => {
  const context = host.switchToHttp();
  const request = context.getRequest<Request>();
  const response = context.getResponse<Response>();
  const statusCode = exception.getStatus();

  const body: ErrorResponseBody = {
    statusCode,
    error: readErrorName(exception),
    message: readMessage(exception),
    requestId: readRequestId(request),
    timestamp: new Date().toISOString(),
    path: request.path,
  };

  response.status(statusCode).json(body);
};
