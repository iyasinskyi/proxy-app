/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/unbound-method */
import { Logger } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PassThrough, Readable } from 'stream';
import type { Request, Response } from 'express';

import { ProxyService } from '../../../src/proxy/proxy.service';
import { UpstreamResolverService } from '../../../src/upstream/upstream-resolver.service';
import { UpstreamFetcherService } from '../../../src/upstream/upstream-fetcher.service';
import { HtmlTransformService } from '../../../src/rewrite/html-transform.service';
import { HeaderRewriteService } from '../../../src/rewrite/header-rewrite.service';
import * as decompressorUtil from '../../../src/common/decompressor.util';

jest.mock('../../../src/common/decompressor.util');

const mockedDecompress = decompressorUtil.decompress as jest.MockedFunction<
  typeof decompressorUtil.decompress
>;

interface MockResponse extends PassThrough {
  _headers: Record<string, string | string[]>;
  _status: number;
  _body: Buffer | null;
  setHeader: jest.Mock;
  status: jest.Mock;
  send: jest.Mock;
}

function createMockRequest(overrides: Partial<Request> = {}): Request {
  return {
    method: 'GET',
    originalUrl: '/some/path',
    url: '/some/path',
    protocol: 'http',
    headers: {},
    get: jest.fn().mockReturnValue('localhost:3000'),
    ...overrides,
  } as unknown as Request;
}

function createMockResponse(): MockResponse {
  const stream = new PassThrough() as MockResponse;
  stream._headers = {};
  stream._status = 200;
  stream._body = null;
  stream.setHeader = jest.fn(
    (key: string, value: string | string[]): MockResponse => {
      stream._headers[key.toLowerCase()] = value;
      return stream;
    },
  );
  stream.status = jest.fn((code: number): MockResponse => {
    stream._status = code;
    return stream;
  });
  stream.send = jest.fn((body: Buffer): MockResponse => {
    stream._body = body;
    return stream;
  });
  return stream;
}

function bodyFromString(content: string): Readable {
  const stream = new PassThrough();
  stream.end(Buffer.from(content, 'utf-8'));
  return stream;
}

function bodyFromBuffer(buf: Buffer): Readable {
  const stream = new PassThrough();
  stream.end(buf);
  return stream;
}

function createReadableRequest(
  method: string,
  body: Buffer,
  overrides: Partial<Request> = {},
): Request {
  const reqStream = new PassThrough();
  const req = createMockRequest({ method, ...overrides });
  req[Symbol.asyncIterator] = reqStream[Symbol.asyncIterator].bind(reqStream);
  reqStream.end(body);
  return req;
}

describe('ProxyService', () => {
  let service: ProxyService;
  let resolver: jest.Mocked<UpstreamResolverService>;
  let fetcher: jest.Mocked<UpstreamFetcherService>;
  let htmlTransform: jest.Mocked<HtmlTransformService>;
  let headerRewrite: jest.Mocked<HeaderRewriteService>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProxyService,
        {
          provide: UpstreamResolverService,
          useValue: {
            resolve: jest.fn().mockReturnValue({
              url: 'https://example.com/some/path',
              origin: 'https://example.com',
              host: 'example.com',
            }),
          },
        },
        {
          provide: UpstreamFetcherService,
          useValue: { fetch: jest.fn() },
        },
        {
          provide: HtmlTransformService,
          useValue: { transform: jest.fn((html: string) => html) },
        },
        {
          provide: HeaderRewriteService,
          useValue: {
            rewriteResponseHeaders: jest.fn(
              (headers: Record<string, string | string[]>) => ({
                ...headers,
              }),
            ),
          },
        },
      ],
    }).compile();

    service = module.get(ProxyService);
    resolver = module.get(UpstreamResolverService);
    fetcher = module.get(UpstreamFetcherService);
    htmlTransform = module.get(HtmlTransformService);
    headerRewrite = module.get(HeaderRewriteService);

    mockedDecompress.mockImplementation((buf) => buf);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function mockFetchResponse(
    statusCode: number,
    headers: Record<string, string | string[]>,
    body: Readable,
  ): void {
    fetcher.fetch.mockResolvedValue({
      statusCode,
      headers,
      body: body as unknown as ReturnType<typeof fetcher.fetch> extends Promise<
        infer R
      >
        ? R extends { body: infer B }
          ? B
          : never
        : never,
    });
  }

  describe('handle — HTML responses', () => {
    it('should buffer, decompress, transform, and send HTML', async () => {
      const html = '<html><body><p>bridge</p></body></html>';
      const transformedHtml = '<html><body><p>bridge™</p></body></html>';

      mockFetchResponse(
        200,
        { 'content-type': 'text/html; charset=utf-8' },
        bodyFromString(html),
      );
      htmlTransform.transform.mockReturnValue(transformedHtml);

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).toHaveBeenCalledWith(html);
      expect(res._status).toBe(200);
      expect(res._body?.toString('utf-8')).toBe(transformedHtml);
    });

    it('should recalculate content-length after transformation', async () => {
      const html = '<p>test</p>';
      const transformed = '<p>test™</p>';

      mockFetchResponse(
        200,
        {
          'content-type': 'text/html',
          'content-length': String(Buffer.byteLength(html)),
        },
        bodyFromString(html),
      );
      htmlTransform.transform.mockReturnValue(transformed);

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(res._headers['content-length']).toBe(
        Buffer.byteLength(transformed),
      );
    });

    it('should strip transfer-encoding and content-length before setting new content-length', async () => {
      mockFetchResponse(
        200,
        {
          'content-type': 'text/html',
          'transfer-encoding': 'chunked',
          'content-length': '999',
        },
        bodyFromString('<p>hi</p>'),
      );
      htmlTransform.transform.mockReturnValue('<p>hi</p>');

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(res._headers['transfer-encoding']).toBeUndefined();
      expect(res._headers['content-length']).toBe(
        Buffer.byteLength('<p>hi</p>'),
      );
    });

    it('should decompress gzipped HTML body', async () => {
      const html = '<p>hello</p>';
      const fakeCompressed = Buffer.from('compressed-data');

      mockFetchResponse(
        200,
        { 'content-type': 'text/html', 'content-encoding': 'gzip' },
        bodyFromBuffer(fakeCompressed),
      );
      mockedDecompress.mockReturnValue(Buffer.from(html, 'utf-8'));
      htmlTransform.transform.mockReturnValue(html);

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(mockedDecompress).toHaveBeenCalledWith(expect.any(Buffer), 'gzip');
      expect(htmlTransform.transform).toHaveBeenCalledWith(html);
    });

    it('should pass content-encoding from original headers to decompress', async () => {
      mockFetchResponse(
        200,
        { 'content-type': 'text/html', 'content-encoding': 'br' },
        bodyFromString('data'),
      );
      mockedDecompress.mockReturnValue(Buffer.from('data'));

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(mockedDecompress).toHaveBeenCalledWith(expect.any(Buffer), 'br');
    });

    it('should preserve upstream status code for HTML responses', async () => {
      mockFetchResponse(
        404,
        { 'content-type': 'text/html' },
        bodyFromString('<h1>Not Found</h1>'),
      );

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(res._status).toBe(404);
    });

    it('should call headerRewrite with proxy origin', async () => {
      mockFetchResponse(
        200,
        { 'content-type': 'text/html' },
        bodyFromString('<p>ok</p>'),
      );

      const req = createMockRequest({
        protocol: 'https',
        get: jest.fn().mockReturnValue('myproxy.com') as Request['get'],
      });
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(headerRewrite.rewriteResponseHeaders).toHaveBeenCalledWith(
        expect.any(Object),
        'https://myproxy.com',
      );
    });
  });

  describe('handle — non-HTML responses (stream)', () => {
    it('should stream non-HTML responses without transformation', async () => {
      const bodyStream = new PassThrough();
      const pipeSpy = jest.spyOn(bodyStream, 'pipe');

      mockFetchResponse(
        200,
        { 'content-type': 'application/javascript', 'content-length': '1234' },
        bodyStream,
      );

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(pipeSpy).toHaveBeenCalledWith(res);
    });

    it('should stream CSS responses without transformation', async () => {
      const bodyStream = new PassThrough();
      const pipeSpy = jest.spyOn(bodyStream, 'pipe');

      mockFetchResponse(200, { 'content-type': 'text/css' }, bodyStream);

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).not.toHaveBeenCalled();
      expect(pipeSpy).toHaveBeenCalledWith(res);
    });

    it('should stream image responses without transformation', async () => {
      const bodyStream = new PassThrough();
      const pipeSpy = jest.spyOn(bodyStream, 'pipe');

      mockFetchResponse(200, { 'content-type': 'image/png' }, bodyStream);

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).not.toHaveBeenCalled();
      expect(pipeSpy).toHaveBeenCalledWith(res);
    });

    it('should preserve upstream status code for streamed responses', async () => {
      const bodyStream = new PassThrough();

      mockFetchResponse(
        304,
        { 'content-type': 'application/javascript' },
        bodyStream,
      );

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(res.status).toHaveBeenCalledWith(304);
    });

    it('should set rewritten headers on streamed response', async () => {
      const bodyStream = new PassThrough();

      headerRewrite.rewriteResponseHeaders.mockReturnValue({
        'content-type': 'application/javascript',
        'x-custom': 'value',
      });

      mockFetchResponse(
        200,
        { 'content-type': 'application/javascript', 'x-custom': 'value' },
        bodyStream,
      );

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(res._headers['x-custom']).toBe('value');
    });
  });

  describe('handle — request resolution and forwarding', () => {
    it('should resolve path from req.originalUrl', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(200, { 'content-type': 'text/css' }, bodyStream);

      const req = createMockRequest({ originalUrl: '/api/docs' });
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(resolver.resolve).toHaveBeenCalledWith('/api/docs');
    });

    it('should fall back to req.url when originalUrl is empty', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(200, { 'content-type': 'text/css' }, bodyStream);

      const req = createMockRequest({ originalUrl: '', url: '/fallback' });
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(resolver.resolve).toHaveBeenCalledWith('/fallback');
    });

    it('should forward GET request without body', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(200, { 'content-type': 'text/css' }, bodyStream);

      const req = createMockRequest({ method: 'GET' });
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(fetcher.fetch).toHaveBeenCalledWith(
        'https://example.com/some/path',
        'example.com',
        expect.any(Object),
        'GET',
        undefined,
      );
    });

    it('should forward HEAD request without body', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(200, {}, bodyStream);

      const req = createMockRequest({ method: 'HEAD' });
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(fetcher.fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.any(Object),
        'HEAD',
        undefined,
      );
    });

    it('should read and forward body for POST requests', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(
        201,
        { 'content-type': 'application/json' },
        bodyStream,
      );

      const req = createReadableRequest('POST', Buffer.from('{"key":"value"}'));
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(fetcher.fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.any(Object),
        'POST',
        expect.any(Buffer),
      );
      const passedBody = fetcher.fetch.mock.calls[0][4];
      expect(passedBody?.toString()).toBe('{"key":"value"}');
    });

    it('should read and forward body for PUT requests', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(200, { 'content-type': 'text/plain' }, bodyStream);

      const req = createReadableRequest('PUT', Buffer.from('updated'));
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(fetcher.fetch).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(String),
        expect.any(Object),
        'PUT',
        expect.any(Buffer),
      );
    });
  });

  describe('handle — content-type detection', () => {
    it('should treat text/html with charset as HTML', async () => {
      mockFetchResponse(
        200,
        { 'content-type': 'text/html; charset=utf-8' },
        bodyFromString('<p>hi</p>'),
      );

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).toHaveBeenCalled();
    });

    it('should not treat text/plain as HTML', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(200, { 'content-type': 'text/plain' }, bodyStream);

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).not.toHaveBeenCalled();
    });

    it('should not treat application/json as HTML', async () => {
      const bodyStream = new PassThrough();
      mockFetchResponse(
        200,
        { 'content-type': 'application/json' },
        bodyStream,
      );

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).not.toHaveBeenCalled();
    });

    it('should stream response when content-type is missing', async () => {
      const bodyStream = new PassThrough();
      const pipeSpy = jest.spyOn(bodyStream, 'pipe');

      mockFetchResponse(200, {}, bodyStream);

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(htmlTransform.transform).not.toHaveBeenCalled();
      expect(pipeSpy).toHaveBeenCalledWith(res);
    });
  });

  describe('handle — header handling edge cases', () => {
    it('should skip transfer-encoding when setting headers', async () => {
      headerRewrite.rewriteResponseHeaders.mockReturnValue({
        'content-type': 'text/css',
        'transfer-encoding': 'chunked',
      });

      const bodyStream = new PassThrough();
      mockFetchResponse(
        200,
        { 'content-type': 'text/css', 'transfer-encoding': 'chunked' },
        bodyStream,
      );

      const req = createMockRequest();
      const res = createMockResponse();

      await service.handle(req, res as unknown as Response);

      expect(res._headers['transfer-encoding']).toBeUndefined();
    });

    it('should handle setHeader errors gracefully', async () => {
      jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});

      headerRewrite.rewriteResponseHeaders.mockReturnValue({
        'content-type': 'text/html',
        'bad-header': 'value',
      });

      mockFetchResponse(
        200,
        { 'content-type': 'text/html', 'bad-header': 'value' },
        bodyFromString('<p>ok</p>'),
      );

      const req = createMockRequest();
      const res = createMockResponse();
      const originalSetHeader = res.setHeader;
      res.setHeader = jest.fn((key: string, value: string | string[]) => {
        if (key === 'bad-header') throw new Error('Invalid header');
        originalSetHeader(key, value);
      });

      await expect(
        service.handle(req, res as unknown as Response),
      ).resolves.not.toThrow();
    });
  });
});
