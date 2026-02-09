import { Injectable, Logger } from '@nestjs/common';
import { request } from 'undici';
import type { Dispatcher } from 'undici';
import { AppConfigService } from '../config/config.service';
import { ProxyException } from '../common/filters/proxy-exception.filter';
import { REQUEST_HEADERS_TO_FORWARD } from '../common/constants';

/**
 * Normalized shape of an upstream HTTP response.
 */
export interface UpstreamResponse {
  statusCode: number;
  headers: Record<string, string | string[]>;
  body: Dispatcher.ResponseData['body'];
}

/**
 * Performs HTTP requests to the upstream server using`undici`.
 *
 * @see {@link UpstreamResponse}
 * @see {@link REQUEST_HEADERS_TO_FORWARD}
 */
@Injectable()
export class UpstreamFetcherService {
  private readonly logger = new Logger(UpstreamFetcherService.name);

  constructor(private readonly config: AppConfigService) {}

  /**
   * Sends an HTTP request to the upstream and returns a normalized response.
   *
   * @param upstreamUrl - Fully-qualified URL to fetch.
   * @param upstreamHost - Value to set for the forwarded `Host` header.
   * @param incomingHeaders - Raw headers from the client request.
   * @param method - HTTP method (GET, POST, etc.).
   * @param body - Optional request body buffer for non-GET / non-HEAD methods.
   *
   * @returns The upstream response containing status code, headers, body stream.
   *
   * @throws {ProxyException} With status 504 when the
   *   upstream request exceeds the configured timeout.
   * @throws {ProxyException} With status 502 for any
   *   other network or upstream failure.
   */
  async fetch(
    upstreamUrl: string,
    upstreamHost: string,
    incomingHeaders: Record<string, string | string[] | undefined>,
    method: string,
    body?: Buffer,
  ): Promise<UpstreamResponse> {
    const headers: Record<string, string> = {};

    for (const key of REQUEST_HEADERS_TO_FORWARD) {
      const value = incomingHeaders[key];
      if (value !== undefined) {
        headers[key] = Array.isArray(value) ? value.join(', ') : value;
      }
    }

    headers['host'] = upstreamHost;
    headers['accept-encoding'] = 'identity';

    if (headers['referer']) {
      try {
        const refererUrl = new URL(headers['referer']);
        const targetOrigin = this.config.targetOrigin;
        headers['referer'] =
          `${targetOrigin}${refererUrl.pathname}${refererUrl.search}`;
      } catch {
        delete headers['referer'];
      }
    }

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.upstreamTimeoutMs,
    );

    try {
      this.logger.debug(`Fetching upstream: ${method} ${upstreamUrl}`);

      const response = await request(upstreamUrl, {
        method: method as Dispatcher.HttpMethod,
        headers,
        body: body && body.length > 0 ? body : undefined,
        signal: controller.signal,
      });

      const responseHeaders: Record<string, string | string[]> = {};
      const rawHeaders = response.headers;
      for (const [key, value] of Object.entries(rawHeaders)) {
        if (value !== undefined) {
          responseHeaders[key] = value;
        }
      }

      return {
        statusCode: response.statusCode,
        headers: responseHeaders,
        body: response.body,
      };
    } catch (error: unknown) {
      const err = error instanceof Error ? error : new Error(String(error));
      if (
        err.name === 'AbortError' ||
        err.message.includes('aborted') ||
        err.message.includes('AbortError')
      ) {
        throw new ProxyException(504, 'Gateway Timeout', upstreamUrl);
      }
      this.logger.error(
        `Upstream fetch failed: ${err.message} | url: ${upstreamUrl}`,
      );
      throw new ProxyException(502, `Bad Gateway: ${err.message}`, upstreamUrl);
    } finally {
      clearTimeout(timeout);
    }
  }
}
