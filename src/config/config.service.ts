import { Injectable, Logger } from '@nestjs/common';
import { ConfigService as NestConfigService } from '@nestjs/config';

/**
 * Typed wrapper around NestJS `ConfigService` that validates and exposes all
 * proxy-related configuration values read from environment variables.
 *
 * @see {@link AppConfigModule}
 */
@Injectable()
export class AppConfigService {
  private readonly logger = new Logger(AppConfigService.name);

  /**
   * Parsed upstream target URL.
   */
  public readonly targetUrl: URL;

  /**
   * Port the proxy server listens on.
   *
   * @default 3000
   */
  public readonly port: number;

  /**
   * Maximum time (in ms) to wait for an upstream response before aborting.
   *
   * @default 10000
   */
  public readonly upstreamTimeoutMs: number;

  /**
   * Application log level.
   *
   * @default 'info'
   */
  public readonly logLevel: string;

  /**
   * @param configService - NestJS config service used to
   *   read environment variables.
   *
   * @throws {Error} If the required `TARGET_URL` env var
   *   is missing.
   */
  constructor(private readonly configService: NestConfigService) {
    const rawTargetUrl = this.require('TARGET_URL');

    this.targetUrl = new URL(rawTargetUrl);
    this.port = Number(this.configService.get('PORT') ?? 3000);
    this.upstreamTimeoutMs = Number(
      this.configService.get('UPSTREAM_TIMEOUT_MS') ?? 10000,
    );
    this.logLevel = this.configService.get('LOG_LEVEL') ?? 'info';
    this.logger.log(`Proxy configured for upstream: ${this.targetUrl.origin}`);
  }

  /**
   * Retrieves a required env variable and throws when the value is missing
   * or empty.
   *
   * @param key - Environment variable name.
   *
   * @returns The non-empty string value.
   *
   * @throws {Error} When the variable is not set.
   */
  private require(key: string): string {
    const value = this.configService.get<string>(key);
    if (!value) {
      const errorMessage = `${key} environment variable is required`;
      throw new Error(errorMessage);
    }
    return value;
  }

  /**
   * Origin portion of the target URL (scheme + host + port).
   */
  get targetOrigin(): string {
    return this.targetUrl.origin;
  }

  /**
   * Host (with optional port) of the upstream target, `example.com` or
   * `example.com:8080`.
   */
  get targetHost(): string {
    return this.targetUrl.host;
  }
}
