import { Injectable, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { Readable } from 'stream';

import { UpstreamResolverService } from '../upstream/upstream-resolver.service';
import { UpstreamFetcherService } from '../upstream/upstream-fetcher.service';
import { HtmlTransformService } from '../rewrite/html-transform.service';
import { HeaderRewriteService } from '../rewrite/header-rewrite.service';
import { decompress } from '../common/decompressor.util';

/**
 * Core proxy orchestrator that resolves the upstream URL, fetches the response,
 * rewrites headers and (for HTML) transforms the body before sending it to the
 * client.
 *
 * @see {@link UpstreamResolverService}
 * @see {@link UpstreamFetcherService}
 * @see {@link HtmlTransformService}
 * @see {@link HeaderRewriteService}
 */
@Injectable()
export class ProxyService {
  private readonly logger = new Logger(ProxyService.name);

  constructor(
    private readonly resolver: UpstreamResolverService,
    private readonly fetcher: UpstreamFetcherService,
    private readonly htmlTransform: HtmlTransformService,
    private readonly headerRewrite: HeaderRewriteService,
  ) {}

  /**
   * Handles a single proxy request end-to-end: resolves the upstream URL,
   * forwards the request, rewrites response headers, and either transforms the
   * HTML body or streams non-HTML content directly.
   *
   * @param req - Incoming Express request from the client.
   * @param res - Express response used to relay the upstream reply.
   */
  async handle(req: Request, res: Response): Promise<void> {
    const startTime = Date.now();
    const path = req.originalUrl || req.url;

    const { url: upstreamUrl, host: upstreamHost } =
      this.resolver.resolve(path);

    const requestBody =
      req.method !== 'GET' && req.method !== 'HEAD'
        ? await this.readStream(req)
        : undefined;

    const upstreamResponse = await this.fetcher.fetch(
      upstreamUrl,
      upstreamHost,
      req.headers,
      req.method,
      requestBody,
    );

    const contentType =
      this.getHeader(upstreamResponse.headers, 'content-type') || '';
    const isHtml = contentType.includes('text/html');

    const proxyOrigin = `${req.protocol}://${req.get('host')}`;
    const rewrittenHeaders = this.headerRewrite.rewriteResponseHeaders(
      upstreamResponse.headers,
      proxyOrigin,
    );

    if (isHtml) {
      await this.handleHtmlResponse(
        upstreamResponse.statusCode,
        upstreamResponse.headers,
        rewrittenHeaders,
        upstreamResponse.body as Readable,
        res,
      );
    } else {
      this.handleStreamResponse(
        upstreamResponse.statusCode,
        rewrittenHeaders,
        upstreamResponse.body as Readable,
        res,
      );
    }

    const duration = Date.now() - startTime;
    this.logger.log(
      `${req.method} ${path} → ${upstreamUrl} | ${upstreamResponse.statusCode} | ${duration}ms`,
    );
  }

  /**
   * Buffers, decompresses, and transforms an HTML response body, then sends it
   * to the client with an updated `content-length`.
   *
   * @param statusCode - HTTP status from upstream.
   * @param originalHeaders - Raw upstream headers.
   * @param rewrittenHeaders - Headers after URL / policy rewriting.
   * @param body - Readable stream of the upstream body.
   * @param res - Express response to write into.
   */
  private async handleHtmlResponse(
    statusCode: number,
    originalHeaders: Record<string, string | string[]>,
    rewrittenHeaders: Record<string, string | string[]>,
    body: Readable,
    res: Response,
  ): Promise<void> {
    const rawBuffer = await this.readStream(body);

    const contentEncoding = this.getHeader(originalHeaders, 'content-encoding');
    const decompressed = decompress(rawBuffer, contentEncoding);
    const html = decompressed.toString('utf-8');

    const transformed = this.htmlTransform.transform(html);
    const resultBuffer = Buffer.from(transformed, 'utf-8');

    delete rewrittenHeaders['content-length'];
    delete rewrittenHeaders['transfer-encoding'];

    this.setHeaders(res, rewrittenHeaders);
    res.setHeader('content-length', resultBuffer.length);
    res.status(statusCode).send(resultBuffer);
  }

  /**
   * Pipes a non-HTML upstream response body directly to the client without
   * buffering.
   *
   * @param statusCode - HTTP status from upstream.
   * @param headers - Rewritten response headers.
   * @param body - Readable stream of the upstream body.
   * @param res - Express response to pipe into.
   */
  private handleStreamResponse(
    statusCode: number,
    headers: Record<string, string | string[]>,
    body: Readable,
    res: Response,
  ): void {
    this.setHeaders(res, headers);
    res.status(statusCode);
    body.pipe(res);
  }

  /**
   * Collects all chunks from a readable stream into a single concatenated
   * buffer.
   *
   * @param stream - Any Node.js readable stream.
   *
   * @returns The full contents of the stream as a buffer.
   */
  private async readStream(stream: Readable): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(
        Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string),
      );
    }
    return Buffer.concat(chunks);
  }

  /**
   * Applies a header map to an Express response, silently skipping
   * `transfer-encoding` and logging any errors.
   *
   * @param res - Express response to set headers on.
   * @param headers - Key-value header map to apply.
   */
  private setHeaders(
    res: Response,
    headers: Record<string, string | string[]>,
  ): void {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'transfer-encoding') continue;
      try {
        res.setHeader(key, value);
      } catch (error) {
        this.logger.error('Error happens for with setting headers.', error);
      }
    }
  }

  /**
   * Case-insensitive single-value header lookup.
   *
   * @param headers - Header map to search.
   * @param key - Header name (matched case-insensitively).
   *
   * @returns The first value if present, otherwise`undefined`.
   */
  private getHeader(
    headers: Record<string, string | string[]>,
    key: string,
  ): string | undefined {
    const value = headers[key] || headers[key.toLowerCase()];
    if (!value) return undefined;
    return Array.isArray(value) ? value[0] : value;
  }
}
