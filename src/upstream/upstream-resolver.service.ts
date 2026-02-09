import { Injectable } from '@nestjs/common';
import { AppConfigService } from '../config/config.service';

/**
 * Resolved upstream target containing the full URL and
 * its host/origin components needed for header
 * forwarding.
 */
export interface ResolvedUpstream {
  url: string;
  origin: string;
  host: string;
}

/**
 * Translates incoming request paths into upstream URLs
 * based on the configured target origin.
 *
 * @see {@link ResolvedUpstream}
 * @see {@link AppConfigService}
 */
@Injectable()
export class UpstreamResolverService {
  constructor(private readonly config: AppConfigService) {}

  /**
   * Combines the configured upstream origin with the given request path
   * to produce upstream URL.
   *
   * @param path - Incoming request path.
   *
   * @returns ResolvedUpstream
   */
  resolve(path: string): ResolvedUpstream {
    const origin = this.config.targetOrigin;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${origin}${normalizedPath}`;

    return {
      url,
      origin,
      host: this.config.targetHost,
    };
  }
}
