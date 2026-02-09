import { Controller, All, Req, Res, Get } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ProxyService } from './proxy.service';

/**
 * Catch-all controller that forwards every incoming HTTP request to the
 * upstream server through {@link ProxyService}.
 *
 * @see {@link ProxyService}
 */
@Controller()
export class ProxyController {
  constructor(private readonly proxyService: ProxyService) {}

  /**
   * Lightweight liveness / readiness check endpoint.
   *
   * @returns A JSON object with `status` and`upstreamConfigured` fields.
   */
  @Get('health')
  health() {
    return { status: 'ok', upstreamConfigured: true };
  }

  /**
   * Proxies every unmatched HTTP method + path combination to the upstream
   * server.
   *
   * @param req - Incoming Express request.
   * @param res - Express response used to stream the upstream reply back
   * to the client.
   */
  @All('*')
  async proxy(@Req() req: Request, @Res() res: Response): Promise<void> {
    await this.proxyService.handle(req, res);
  }
}
