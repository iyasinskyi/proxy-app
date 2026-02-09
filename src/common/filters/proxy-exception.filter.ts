import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/**
 * Domain-specific error thrown when the proxy encounters
 * a problem communicating with the upstream server.
 *
 * @see {@link ProxyExceptionFilter}
 */
export class ProxyException extends Error {
  /**
   * @param statusCode - HTTP status code to return to the
   *   client (e.g. 502, 504).
   * @param message - Human-readable error description.
   * @param upstreamUrl - The upstream URL that caused the
   *   failure, included in log output for diagnostics.
   */
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly upstreamUrl?: string,
  ) {
    super(message);
    this.name = 'ProxyException';
  }
}

/**
 * Global exception filter that normalizes all uncaught
 * errors into a consistent JSON response shape.
 *
 * Handles three tiers of exceptions:
 * 1. {@link ProxyException} — upstream-related failures.
 * 2. {@link HttpException} — standard NestJS errors.
 * 3. Generic `Error` — unexpected / unhandled errors.
 *
 * @see {@link ProxyException}
 */
@Catch(ProxyException, HttpException, Error)
export class ProxyExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProxyExceptionFilter.name);

  /**
   * Converts an exception into a JSON error response.
   *
   * @param exception - The caught exception instance.
   * @param host - NestJS arguments host providing access
   *   to the underlying HTTP response.
   */
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception instanceof ProxyException) {
      this.logger.error(
        `Proxy error: ${exception.message}` +
          (exception.upstreamUrl
            ? ` | upstream: ${exception.upstreamUrl}`
            : ''),
      );
      response.status(exception.statusCode).json({
        statusCode: exception.statusCode,
        message: exception.message,
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      response.status(status).json({
        statusCode: status,
        message: exception.message,
      });
      return;
    }

    const error =
      exception instanceof Error ? exception : new Error(String(exception));
    this.logger.error(`Unhandled error: ${error.message}`, error.stack);
    response.status(500).json({
      statusCode: 500,
      message: 'Internal server error',
    });
  }
}
