import { UrlRewriteService } from '../../../src/rewrite/url-rewrite.service';
import { AppConfigService } from '../../../src/config/config.service';
import { load } from 'cheerio';

describe('UrlRewriteService', () => {
  let service: UrlRewriteService;
  const upstreamOrigin = 'https://docs.nestjs.com';
  const upstreamHost = 'docs.nestjs.com';

  beforeEach(() => {
    const mockConfig = {
      targetOrigin: upstreamOrigin,
      targetHost: upstreamHost,
    } as unknown as AppConfigService;
    service = new UrlRewriteService(mockConfig);
  });

  describe('rewriteUrl', () => {
    it('should rewrite absolute upstream URLs to relative paths', () => {
      expect(
        service.rewriteUrl(
          'https://docs.nestjs.com/guards',
          upstreamOrigin,
          upstreamHost,
        ),
      ).toBe('/guards');
    });

    it('should rewrite upstream root to /', () => {
      expect(
        service.rewriteUrl(
          'https://docs.nestjs.com',
          upstreamOrigin,
          upstreamHost,
        ),
      ).toBe('/');
    });

    it('should rewrite protocol-relative upstream URLs', () => {
      expect(
        service.rewriteUrl(
          '//docs.nestjs.com/guards',
          upstreamOrigin,
          upstreamHost,
        ),
      ).toBe('/guards');
    });

    it('should leave relative URLs unchanged', () => {
      expect(service.rewriteUrl('/guards', upstreamOrigin, upstreamHost)).toBe(
        '/guards',
      );
    });

    it('should leave external URLs unchanged', () => {
      expect(
        service.rewriteUrl(
          'https://github.com/nestjs',
          upstreamOrigin,
          upstreamHost,
        ),
      ).toBe('https://github.com/nestjs');
    });

    it('should leave empty strings unchanged', () => {
      expect(service.rewriteUrl('', upstreamOrigin, upstreamHost)).toBe('');
    });

    it('should preserve query strings in rewritten URLs', () => {
      expect(
        service.rewriteUrl(
          'https://docs.nestjs.com/guards?v=10',
          upstreamOrigin,
          upstreamHost,
        ),
      ).toBe('/guards?v=10');
    });

    it('should preserve hash fragments in rewritten URLs', () => {
      expect(
        service.rewriteUrl(
          'https://docs.nestjs.com/guards#custom',
          upstreamOrigin,
          upstreamHost,
        ),
      ).toBe('/guards#custom');
    });
  });

  describe('rewriteUrls (HTML)', () => {
    it('should rewrite href attributes on a tags', () => {
      const $ = load(
        '<html><body><a href="https://docs.nestjs.com/guards">link</a></body></html>',
      );
      service.rewriteUrls($, upstreamOrigin);
      expect($('a').attr('href')).toBe('/guards');
    });

    it('should rewrite src attributes on script tags', () => {
      const $ = load(
        '<../html><body><script src="https://docs.nestjs.com/main.js"></script></body></..html>',
      );
      service.rewriteUrls($, upstreamOrigin);
      expect($('script').attr('src')).toBe('/main.js');
    });

    it('should handle srcset with multiple entries', () => {
      const $ = load(
        '<html><body><img srcset="https://docs.nestjs.com/img1.png 1x, https://docs.nestjs.com/img2.png 2x"></body></html>',
      );
      service.rewriteUrls($, upstreamOrigin);
      expect($('img').attr('srcset')).toBe('/img1.png 1x, /img2.png 2x');
    });

    it('should not modify external URLs in attributes', () => {
      const $ = load(
        '<html><body><a href="https://github.com/nestjs">link</a></body></html>',
      );
      service.rewriteUrls($, upstreamOrigin);
      expect($('a').attr('href')).toBe('https://github.com/nestjs');
    });
  });
});
