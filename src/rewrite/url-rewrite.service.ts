import { Injectable } from '@nestjs/common';
import type { CheerioAPI } from 'cheerio';
import { URL_ATTRIBUTES } from '../common/constants';
import { AppConfigService } from '../config/config.service';

/**
 * Rewrites absolute upstream URLs found in HTML element attributes,
 * `<meta>` content, and JSON-LD blocks to proxy-relative paths so the browser
 * fetches all sub-resources through the proxy.
 *
 * @see {@link URL_ATTRIBUTES}
 */
@Injectable()
export class UrlRewriteService {
  constructor(private readonly config: AppConfigService) {}

  /**
   * Scans the parsed HTML for known URL-bearing attributes, meta tags,
   * and JSON-LD scripts, replacing every upstream-origin reference with a relative path.
   *
   * @param $ - Cheerio instance loaded with the HTML document.
   * @param upstreamOrigin - The upstream origin to strip (`https://example.com`).
   */
  rewriteUrls($: CheerioAPI, upstreamOrigin: string): void {
    const upstreamHost = this.config.targetHost;

    for (const [attr, tags] of Object.entries(URL_ATTRIBUTES)) {
      const selector = tags.map((tag) => `${tag}[${attr}]`).join(', ');

      $(selector).each((_, el) => {
        const element = $(el);

        if (attr === 'srcset') {
          const srcset = element.attr('srcset');
          if (srcset) {
            element.attr(
              'srcset',
              this.rewriteSrcset(srcset, upstreamOrigin, upstreamHost),
            );
          }
          return;
        }

        const value = element.attr(attr);
        if (value) {
          element.attr(
            attr,
            this.rewriteUrl(value, upstreamOrigin, upstreamHost),
          );
        }
      });
    }

    // Rewrite meta tags (og:url, canonical)
    $('meta[content]').each((_, el) => {
      const element = $(el);
      const content = element.attr('content');
      if (content) {
        element.attr(
          'content',
          this.rewriteUrl(content, upstreamOrigin, upstreamHost),
        );
      }
    });

    // Rewrite JSON-LD blocks (best-effort)
    $('script[type="application/ld+json"]').each((_, el) => {
      const element = $(el);
      const text = element.html();
      if (text) {
        const rewritten = text
          .replace(new RegExp(this.escapeRegex(upstreamOrigin), 'g'), '')
          .replace(new RegExp(`//${this.escapeRegex(upstreamHost)}`, 'g'), '');
        element.html(rewritten);
      }
    });
  }

  /**
   * Converts a single absolute upstream URL to a proxy-relative path by
   * stripping the origin or protocol-relative prefix.
   *
   * @param url - Absolute or protocol-relative URL to rewrite.
   * @param upstreamOrigin - Origin to remove (e.g. `https://example.com`).
   * @param upstreamHost - Host to remove from protocol-relative URL.
   *
   * @returns The proxy-relative path, if it does not match the upstream.
   */
  rewriteUrl(
    url: string,
    upstreamOrigin: string,
    upstreamHost: string,
  ): string {
    if (url.startsWith(upstreamOrigin)) {
      return url.slice(upstreamOrigin.length) || '/';
    }

    if (url.startsWith(`//${upstreamHost}`)) {
      return url.slice(`//${upstreamHost}`.length) || '/';
    }

    return url;
  }

  /**
   * Rewrites every URL entry inside an HTML `srcset` attribute value.
   *
   * @param srcset - Raw `srcset` attribute string (comma-separated entries with optional descriptors).
   * @param upstreamOrigin - Origin to strip.
   * @param upstreamHost - Host to strip from protocol-relative URLs.
   *
   * @returns The rewritten `srcset` string.
   */
  private rewriteSrcset(
    srcset: string,
    upstreamOrigin: string,
    upstreamHost: string,
  ): string {
    return srcset
      .split(',')
      .map((entry) => {
        const parts = entry.trim().split(/\s+/);
        if (parts.length > 0) {
          parts[0] = this.rewriteUrl(parts[0], upstreamOrigin, upstreamHost);
        }
        return parts.join(' ');
      })
      .join(', ');
  }

  /**
   * Escapes special regex characters in a literal string so it can be safely
   * embedded in a `RegExp` pattern.
   *
   * @param str - Plain string to escape.
   *
   * @returns Regex-safe string.
   */
  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
}
