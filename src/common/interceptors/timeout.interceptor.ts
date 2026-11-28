import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  NestInterceptor,
  RequestTimeoutException,
} from '@nestjs/common';
import {
  catchError,
  Observable,
  throwError,
  timeout,
  TimeoutError,
} from 'rxjs';
import { appConfig, type AppConfig } from '../../config/app.config.js';

/**
 * Fails a request that takes longer than REQUEST_TIMEOUT_MS with 408, so a
 * slow dependency cannot pile up open requests. The database has its own
 * statement_timeout, which actually stops the work server-side.
 */
@Injectable()
export class TimeoutInterceptor implements NestInterceptor {
  constructor(@Inject(appConfig.KEY) private readonly config: AppConfig) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next.handle().pipe(
      timeout(this.config.requestTimeoutMs),
      catchError((error: unknown) =>
        throwError(() =>
          error instanceof TimeoutError
            ? new RequestTimeoutException('Request timed out')
            : error,
        ),
      ),
    );
  }
}
