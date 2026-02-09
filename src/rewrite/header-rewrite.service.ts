import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/config.service';
import { RESPONSE_HEADERS_TO_REMOVE } from '../common/constants';

/**
 * Rewrites upstream response headers so that redirect locations point back
 * through the proxy and cookies are stripped of domain restrictions.
 *
 * @see {@link RESPONSE_HEADERS_TO_REMOVE}
 */
@Injectable()
export class HeaderRewriteService {
  constructor(private readonly config: AppConfigService) {}

  /**
   * Produces a new header map with security-policy headers removed, `Location`
   * rewritten to the proxy origin, and `Set-Cookie` domain attributes stripped.
   *
   * @param headers - Raw upstream response headers.
   * @param proxyOrigin - The proxy's own origin.
   *
   * @returns A new header map safe to send to the client.
   */
  rewriteResponseHeaders(
    headers: Record<string, string | string[]>,
    proxyOrigin: string,
  ): Record<string, string | string[]> {
    const result: Record<string, string | string[]> = {};

    for (const [key, value] of Object.entries(headers)) {
      const lowerKey = key.toLowerCase();

      if (this.shouldSkipHeader(lowerKey)) continue;

      if (lowerKey === 'location') {
        result[key] = this.rewriteLocation(this.first(value), proxyOrigin);
        continue;
      }

      if (lowerKey === 'set-cookie') {
        const cookies = Array.isArray(value) ? value : [value];
        result[key] = cookies.map((c) => this.rewriteCookie(c));
        continue;
      }

      result[key] = value;
    }

    return result;
  }

  /**
   * Determines whether a given header should be dropped from the proxied response.
   *
   * @param header - Lowercased header name.
   *
   * @returns `true` when the header is in the removal list or is
   * `content-encoding` (already handled by decompression).
   */
  private shouldSkipHeader(header: string): boolean {
    return (
      RESPONSE_HEADERS_TO_REMOVE.includes(header) ||
      header === 'content-encoding'
    );
  }

  /**
   * Extracts the first string value from a header that may be a single string
   * or an array.
   *
   * @param value - Header value(s).
   *
   * @returns The first (or only) string value.
   */
  private first(value: string | string[]): string {
    return Array.isArray(value) ? value[0] : value;
  }

  /**
   * Replaces the upstream origin in a `Location` header with the proxy origin
   * so redirects stay on the proxy.
   *
   * @param location - Original `Location` header value.
   * @param proxyOrigin - Proxy origin to substitute in.
   *
   * @returns The rewritten location URL.
   */
  private rewriteLocation(location: string, proxyOrigin: string): string {
    const { targetOrigin, targetHost } = this.config;

    if (location.startsWith(targetOrigin)) {
      return location.replace(targetOrigin, proxyOrigin);
    }

    if (location.startsWith(`//${targetHost}`)) {
      return location.replace(`//${targetHost}`, proxyOrigin);
    }

    return location;
  }

  /**
   * Strips the `domain=` directive from a `Set-Cookie` value so the cookie is
   * scoped to the proxy host.
   *
   * @param cookie - Raw `Set-Cookie` header value.
   *
   * @returns The sanitized cookie string.
   */
  private rewriteCookie(cookie: string): string {
    return cookie.replace(/\s*domain=[^;]*;?/gi, '').replace(/;\s*$/, '');
  }
}
