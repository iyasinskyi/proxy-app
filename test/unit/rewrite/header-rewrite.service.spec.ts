import { HeaderRewriteService } from '../../../src/rewrite/header-rewrite.service';
import { AppConfigService } from '../../../src/config/config.service';

describe('HeaderRewriteService', () => {
  let service: HeaderRewriteService;
  const proxyOrigin = 'http://localhost:3000';

  beforeEach(() => {
    const mockConfig = {
      targetOrigin: 'https://docs.nestjs.com',
      targetHost: 'docs.nestjs.com',
    } as unknown as AppConfigService;
    service = new HeaderRewriteService(mockConfig);
  });

  it('should rewrite Location header from upstream to proxy', () => {
    const headers = {
      location: 'https://docs.nestjs.com/guards',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['location']).toBe('http://localhost:3000/guards');
  });

  it('should rewrite Location header for root path', () => {
    const headers = {
      location: 'https://docs.nestjs.com/',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['location']).toBe('http://localhost:3000/');
  });

  it('should leave external Location headers unchanged', () => {
    const headers = {
      location: 'https://github.com/nestjs',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['location']).toBe('https://github.com/nestjs');
  });

  it('should strip domain from Set-Cookie', () => {
    const headers = {
      'set-cookie': 'sid=abc; domain=docs.nestjs.com; path=/',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    const cookie = Array.isArray(result['set-cookie'])
      ? result['set-cookie'][0]
      : result['set-cookie'];
    expect(cookie).not.toContain('domain=');
    expect(cookie).toContain('sid=abc');
    expect(cookie).toContain('path=/');
  });

  it('should handle Set-Cookie array', () => {
    const headers = {
      'set-cookie': [
        'sid=abc; domain=docs.nestjs.com; path=/',
        'token=xyz; domain=docs.nestjs.com; path=/api',
      ],
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    const cookies = result['set-cookie'] as string[];
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).not.toContain('domain=');
    expect(cookies[1]).not.toContain('domain=');
  });

  it('should strip Content-Security-Policy header', () => {
    const headers = {
      'content-security-policy': "default-src 'self'",
      'content-type': 'text/html',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['content-security-policy']).toBeUndefined();
    expect(result['content-type']).toBe('text/html');
  });

  it('should strip Content-Security-Policy-Report-Only header', () => {
    const headers = {
      'content-security-policy-report-only': "default-src 'self'",
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['content-security-policy-report-only']).toBeUndefined();
  });

  it('should strip Strict-Transport-Security header', () => {
    const headers = {
      'strict-transport-security': 'max-age=31536000',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['strict-transport-security']).toBeUndefined();
  });

  it('should strip X-Frame-Options header', () => {
    const headers = {
      'x-frame-options': 'DENY',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['x-frame-options']).toBeUndefined();
  });

  it('should strip content-encoding header', () => {
    const headers = {
      'content-encoding': 'gzip',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['content-encoding']).toBeUndefined();
  });

  it('should pass through other headers unchanged', () => {
    const headers = {
      'content-type': 'text/html',
      'x-custom': 'value',
    };
    const result = service.rewriteResponseHeaders(headers, proxyOrigin);
    expect(result['content-type']).toBe('text/html');
    expect(result['x-custom']).toBe('value');
  });
});
