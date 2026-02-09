import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import * as http from 'http';
import * as zlib from 'zlib';
import { AppModule } from '../../src/app.module';
import { ProxyExceptionFilter } from '../../src/common/filters/proxy-exception.filter';

let mockUpstream: http.Server;
let mockUpstreamPort: number;

function startMockUpstream(): Promise<void> {
  return new Promise((resolve) => {
    mockUpstream = http.createServer((req, res) => {
      const url = req.url || '/';

      if (url === '/timeout') {
        // Do not respond — simulate a timeout
        return;
      }

      if (url === '/redirect') {
        res.writeHead(301, {
          Location: `http://localhost:${mockUpstreamPort}/destination`,
        });
        res.end();
        return;
      }

      if (url === '/with-cookies') {
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Set-Cookie': `sid=abc; domain=localhost; path=/`,
        });
        res.end('<html><head></head><body><p>cookie page</p></body></html>');
        return;
      }

      if (url === '/asset.js') {
        res.writeHead(200, {
          'Content-Type': 'application/javascript',
        });
        res.end('var bridge = "hello";');
        return;
      }

      if (url === '/asset.css') {
        res.writeHead(200, { 'Content-Type': 'text/css' });
        res.end('.bridge { color: red; }');
        return;
      }

      if (url === '/gzip') {
        const html =
          '<html><head></head><body><p>bridge across</p></body></html>';
        const compressed = zlib.gzipSync(Buffer.from(html));
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Encoding': 'gzip',
        });
        res.end(compressed);
        return;
      }

      if (url === '/brotli') {
        const html =
          '<html><head></head><body><p>bridge across</p></body></html>';
        const compressed = zlib.brotliCompressSync(Buffer.from(html));
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Encoding': 'br',
        });
        res.end(compressed);
        return;
      }

      if (url === '/with-csp') {
        res.writeHead(200, {
          'Content-Type': 'text/html',
          'Content-Security-Policy': "default-src 'self'",
          'Strict-Transport-Security': 'max-age=31536000',
        });
        res.end('<html><head></head><body><p>secure page</p></body></html>');
        return;
      }

      if (url === '/with-links') {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(
          `<html><head></head><body>` +
            `<a href="http://localhost:${mockUpstreamPort}/guards">internal</a>` +
            `<a href="https://github.com/nestjs">external</a>` +
            `</body></html>`,
        );
        return;
      }

      // Default: HTML page
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(
        '<html><head></head><body><h1>NestJS</h1><p>The bridge across the valley</p></body></html>',
      );
    });

    mockUpstream.listen(0, () => {
      const addr = mockUpstream.address();
      if (addr && typeof addr === 'object') {
        mockUpstreamPort = addr.port;
      }
      resolve();
    });
  });
}

describe('Proxy E2E', () => {
  let app: INestApplication;
  let httpServer: http.Server;

  beforeAll(async () => {
    await startMockUpstream();

    process.env.TARGET_URL = `http://localhost:${mockUpstreamPort}`;
    process.env.UPSTREAM_TIMEOUT_MS = '2000';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication({ bodyParser: false });
    app.useGlobalFilters(new ProxyExceptionFilter());
    await app.init();
    httpServer = app.getHttpServer() as http.Server;
  });

  afterAll(async () => {
    await app?.close();
    await new Promise<void>((resolve) => {
      mockUpstream?.close(() => resolve());
    });
  });

  it('should proxy HTML and apply ™ to 6-letter words', async () => {
    const res = await request(httpServer).get('/').expect(200);
    expect(res.text).toContain('bridge™');
    expect(res.text).toContain('across™');
    expect(res.text).toContain('valley™');
    // NestJS is exactly 6 letters, so it also gets ™
    expect(res.text).toContain('NestJS™');
  });

  it('should stream JS assets unchanged', async () => {
    const res = await request(httpServer).get('/asset.js').expect(200);
    expect(res.text).toBe('var bridge = "hello";');
    expect(res.text).not.toContain('™');
  });

  it('should stream CSS assets unchanged', async () => {
    const res = await request(httpServer).get('/asset.css').expect(200);
    expect(res.text).toBe('.bridge { color: red; }');
    expect(res.text).not.toContain('™');
  });

  it('should handle gzip-compressed upstream responses', async () => {
    const res = await request(httpServer).get('/gzip').expect(200);
    expect(res.text).toContain('bridge™');
    expect(res.text).toContain('across™');
  });

  it('should handle brotli-compressed upstream responses', async () => {
    const res = await request(httpServer).get('/brotli').expect(200);
    expect(res.text).toContain('bridge™');
    expect(res.text).toContain('across™');
  });

  it('should rewrite Location header on redirects', async () => {
    const res = await request(httpServer).get('/redirect').expect(301);
    expect(res.headers['location']).not.toContain(
      `localhost:${mockUpstreamPort}`,
    );
  });

  it('should strip domain from Set-Cookie', async () => {
    const res = await request(httpServer).get('/with-cookies').expect(200);
    const cookies = res.headers['set-cookie'];
    const cookieStr = Array.isArray(cookies) ? cookies.join('; ') : cookies;
    expect(cookieStr).toContain('sid=abc');
    expect(cookieStr).not.toMatch(/domain=/i);
  });

  it('should strip CSP and HSTS headers', async () => {
    const res = await request(httpServer).get('/with-csp').expect(200);
    expect(res.headers['content-security-policy']).toBeUndefined();
    expect(res.headers['strict-transport-security']).toBeUndefined();
  });

  it('should rewrite internal URLs in HTML', async () => {
    const res = await request(httpServer).get('/with-links').expect(200);
    expect(res.text).toContain('href="/guards"');
    expect(res.text).toContain('href="https://github.com/nestjs"');
  });

  it('should return 504 on upstream timeout', async () => {
    const res = await request(httpServer).get('/timeout').expect(504);
    expect((res.body as { message: string }).message).toContain(
      'Gateway Timeout',
    );
  }, 10000);

  it('should return health check', async () => {
    const res = await request(httpServer).get('/health').expect(200);
    expect(res.body).toEqual({
      status: 'ok',
      upstreamConfigured: true,
    });
  });

  it('should inject SPA patching script', async () => {
    const res = await request(httpServer).get('/').expect(200);
    expect(res.text).toContain('history.pushState');
    expect(res.text).toContain('history.replaceState');
  });

  it('should inject MutationObserver for client-side TM', async () => {
    const res = await request(httpServer).get('/').expect(200);
    expect(res.text).toContain('MutationObserver');
    expect(res.text).toContain('characterData');
  });

  it('should recalculate content-length after transformation', async () => {
    const res = await request(httpServer).get('/').expect(200);
    const contentLength = parseInt(res.headers['content-length'], 10);
    expect(contentLength).toBe(Buffer.byteLength(res.text, 'utf-8'));
  });
});
