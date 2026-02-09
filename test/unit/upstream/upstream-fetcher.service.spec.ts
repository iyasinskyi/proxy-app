import { Logger } from '@nestjs/common';
import { PassThrough } from 'stream';

import { UpstreamFetcherService } from '../../../src/upstream/upstream-fetcher.service';
import { AppConfigService } from '../../../src/config/config.service';
import { ProxyException } from '../../../src/common/filters/proxy-exception.filter';
import * as undici from 'undici';

jest.mock('undici', () => ({
  request: jest.fn(),
}));

const mockedRequest = undici.request as jest.MockedFunction<
  typeof undici.request
>;

function createMockConfig(
  overrides: Partial<{
    targetOrigin: string;
    upstreamTimeoutMs: number;
  }> = {},
): AppConfigService {
  return {
    targetOrigin: 'https://example.com',
    upstreamTimeoutMs: 10000,
    ...overrides,
  } as unknown as AppConfigService;
}

function mockUndiciResponse(
  statusCode: number,
  headers: Record<string, string | string[]> = {},
): void {
  mockedRequest.mockResolvedValue({
    statusCode,
    headers,
    body: new PassThrough(),
  } as unknown as Awaited<ReturnType<typeof undici.request>>);
}

describe('UpstreamFetcherService', () => {
  let service: UpstreamFetcherService;

  beforeEach(() => {
    jest.useFakeTimers();
    mockedRequest.mockReset();
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    service = new UpstreamFetcherService(createMockConfig());
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('header forwarding', () => {
    it('should forward only allowed headers from incoming request', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        {
          'user-agent': 'TestBot/1.0',
          accept: 'text/html',
          'accept-language': 'en',
          cookie: 'sid=abc',
          'content-type': 'text/plain',
          'content-length': '100',
          'x-custom-header': 'should-be-dropped',
          authorization: 'Bearer secret',
        },
        'GET',
      );

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['user-agent']).toBe('TestBot/1.0');
      expect(calledHeaders['accept']).toBe('text/html');
      expect(calledHeaders['accept-language']).toBe('en');
      expect(calledHeaders['cookie']).toBe('sid=abc');
      expect(calledHeaders['content-type']).toBe('text/plain');
      expect(calledHeaders['content-length']).toBe('100');
      expect(calledHeaders['x-custom-header']).toBeUndefined();
      expect(calledHeaders['authorization']).toBeUndefined();
    });

    it('should join array header values with comma', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        { accept: ['text/html', 'application/json'] },
        'GET',
      );

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['accept']).toBe('text/html, application/json');
    });

    it('should skip undefined incoming header values', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        { 'user-agent': undefined, accept: 'text/html' },
        'GET',
      );

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['user-agent']).toBeUndefined();
      expect(calledHeaders['accept']).toBe('text/html');
    });

    it('should set host header to upstream host', async () => {
      mockUndiciResponse(200);

      await service.fetch('https://example.com/page', 'example.com', {}, 'GET');

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['host']).toBe('example.com');
    });

    it('should force accept-encoding to identity', async () => {
      mockUndiciResponse(200);

      await service.fetch('https://example.com/page', 'example.com', {}, 'GET');

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['accept-encoding']).toBe('identity');
    });
  });

  describe('referer rewriting', () => {
    it('should rewrite referer to target origin', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        { referer: 'http://localhost:3000/docs?q=1' },
        'GET',
      );

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['referer']).toBe('https://example.com/docs?q=1');
    });

    it('should preserve path and search params in referer', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        { referer: 'http://localhost:3000/api/search?q=test&page=2' },
        'GET',
      );

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['referer']).toBe(
        'https://example.com/api/search?q=test&page=2',
      );
    });

    it('should delete referer if it is an invalid URL', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        { referer: 'not-a-valid-url' },
        'GET',
      );

      const calledHeaders = mockedRequest.mock.calls[0][1]?.headers as Record<
        string,
        string
      >;
      expect(calledHeaders['referer']).toBeUndefined();
    });
  });

  describe('request method and body', () => {
    it('should pass the HTTP method to undici', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        {},
        'POST',
        Buffer.from('data'),
      );

      expect(mockedRequest.mock.calls[0][1]?.method).toBe('POST');
    });

    it('should pass body buffer to undici for POST', async () => {
      mockUndiciResponse(201);
      const body = Buffer.from('{"key":"val"}');

      await service.fetch(
        'https://example.com/api',
        'example.com',
        {},
        'POST',
        body,
      );

      expect(mockedRequest.mock.calls[0][1]?.body).toBe(body);
    });

    it('should not pass body for GET requests', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        {},
        'GET',
        undefined,
      );

      expect(mockedRequest.mock.calls[0][1]?.body).toBeUndefined();
    });

    it('should not pass empty buffer as body', async () => {
      mockUndiciResponse(200);

      await service.fetch(
        'https://example.com/page',
        'example.com',
        {},
        'POST',
        Buffer.alloc(0),
      );

      expect(mockedRequest.mock.calls[0][1]?.body).toBeUndefined();
    });
  });

  describe('response handling', () => {
    it('should return statusCode, headers, and body', async () => {
      const responseBody = new PassThrough();
      mockedRequest.mockResolvedValue({
        statusCode: 200,
        headers: { 'content-type': 'text/html', 'x-custom': 'val' },
        body: responseBody,
      } as unknown as Awaited<ReturnType<typeof undici.request>>);

      const result = await service.fetch(
        'https://example.com/page',
        'example.com',
        {},
        'GET',
      );

      expect(result.statusCode).toBe(200);
      expect(result.headers['content-type']).toBe('text/html');
      expect(result.headers['x-custom']).toBe('val');
      expect(result.body).toBe(responseBody);
    });

    it('should omit undefined header values from response', async () => {
      mockedRequest.mockResolvedValue({
        statusCode: 200,
        headers: {
          'content-type': 'text/html',
          'x-undefined': undefined,
        },
        body: new PassThrough(),
      } as unknown as Awaited<ReturnType<typeof undici.request>>);

      const result = await service.fetch(
        'https://example.com/page',
        'example.com',
        {},
        'GET',
      );

      expect(result.headers['content-type']).toBe('text/html');
      expect('x-undefined' in result.headers).toBe(false);
    });

    it('should forward upstream 4xx status codes', async () => {
      mockUndiciResponse(404);

      const result = await service.fetch(
        'https://example.com/missing',
        'example.com',
        {},
        'GET',
      );

      expect(result.statusCode).toBe(404);
    });

    it('should forward upstream 5xx status codes', async () => {
      mockUndiciResponse(503);

      const result = await service.fetch(
        'https://example.com/error',
        'example.com',
        {},
        'GET',
      );

      expect(result.statusCode).toBe(503);
    });
  });

  describe('error handling', () => {
    it('should throw ProxyException(504) on AbortError by name', async () => {
      const abortError = new Error('The operation was aborted');
      abortError.name = 'AbortError';
      mockedRequest.mockRejectedValue(abortError);

      await expect(
        service.fetch('https://example.com/slow', 'example.com', {}, 'GET'),
      ).rejects.toThrow(ProxyException);

      await expect(
        service.fetch('https://example.com/slow', 'example.com', {}, 'GET'),
      ).rejects.toMatchObject({ statusCode: 504, message: 'Gateway Timeout' });
    });

    it('should throw ProxyException(504) when message contains "aborted"', async () => {
      const error = new Error('request aborted by client');
      mockedRequest.mockRejectedValue(error);

      await expect(
        service.fetch('https://example.com/slow', 'example.com', {}, 'GET'),
      ).rejects.toMatchObject({ statusCode: 504 });
    });

    it('should throw ProxyException(504) when message contains "AbortError"', async () => {
      const error = new Error('AbortError: This operation was aborted');
      mockedRequest.mockRejectedValue(error);

      await expect(
        service.fetch('https://example.com/slow', 'example.com', {}, 'GET'),
      ).rejects.toMatchObject({ statusCode: 504 });
    });

    it('should throw ProxyException(502) on network errors', async () => {
      mockedRequest.mockRejectedValue(new Error('ECONNREFUSED'));

      await expect(
        service.fetch('https://example.com/down', 'example.com', {}, 'GET'),
      ).rejects.toThrow(ProxyException);

      await expect(
        service.fetch('https://example.com/down', 'example.com', {}, 'GET'),
      ).rejects.toMatchObject({
        statusCode: 502,
        message: 'Bad Gateway: ECONNREFUSED',
      });
    });

    it('should throw ProxyException(502) with upstream URL on error', async () => {
      mockedRequest.mockRejectedValue(new Error('connection reset'));

      await expect(
        service.fetch('https://example.com/fail', 'example.com', {}, 'GET'),
      ).rejects.toMatchObject({
        statusCode: 502,
        upstreamUrl: 'https://example.com/fail',
      });
    });

    it('should handle non-Error thrown values', async () => {
      mockedRequest.mockRejectedValue('string error');

      await expect(
        service.fetch('https://example.com/fail', 'example.com', {}, 'GET'),
      ).rejects.toMatchObject({
        statusCode: 502,
        message: 'Bad Gateway: string error',
      });
    });
  });

  describe('timeout', () => {
    it('should pass an AbortSignal to undici request', async () => {
      mockUndiciResponse(200);

      await service.fetch('https://example.com/page', 'example.com', {}, 'GET');

      const signal = mockedRequest.mock.calls[0][1]?.signal;
      expect(signal).toBeDefined();
      expect(signal).toBeInstanceOf(AbortSignal);
    });

    it('should use configured timeout value', () => {
      const config = createMockConfig({ upstreamTimeoutMs: 5000 });
      const svc = new UpstreamFetcherService(config);

      mockUndiciResponse(200);

      const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
      void svc.fetch('https://example.com/page', 'example.com', {}, 'GET');

      const timeoutCall = setTimeoutSpy.mock.calls.find(
        (call) => call[1] === 5000,
      );
      expect(timeoutCall).toBeDefined();
    });

    it('should clear timeout after successful response', async () => {
      mockUndiciResponse(200);
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');

      await service.fetch('https://example.com/page', 'example.com', {}, 'GET');

      expect(clearTimeoutSpy).toHaveBeenCalled();
    });

    it('should clear timeout after failed response', async () => {
      mockedRequest.mockRejectedValue(new Error('fail'));
      const clearTimeoutSpy = jest.spyOn(global, 'clearTimeout');

      await service
        .fetch('https://example.com/page', 'example.com', {}, 'GET')
        .catch(() => {});

      expect(clearTimeoutSpy).toHaveBeenCalled();
    });
  });
});
