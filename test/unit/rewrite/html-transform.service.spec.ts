import { HtmlTransformService } from '../../../src/rewrite/html-transform.service';
import { UrlRewriteService } from '../../../src/rewrite/url-rewrite.service';
import { AppConfigService } from '../../../src/config/config.service';

describe('HtmlTransformService', () => {
  let service: HtmlTransformService;

  const mockConfig = {
    targetOrigin: 'https://example.com',
    targetHost: 'example.com',
    targetUrl: new URL('https://example.com'),
  } as unknown as AppConfigService;

  const mockUrlRewrite = {
    rewriteUrls: jest.fn(),
  } as unknown as UrlRewriteService;

  beforeEach(() => {
    service = new HtmlTransformService(mockUrlRewrite, mockConfig);
    jest.clearAllMocks();
  });

  it('should add ™ to 6-letter words in text nodes', () => {
    const html =
      '<html><head></head><body><p>The bridge across the valley</p></body></html>';
    const result = service.transform(html);
    expect(result).toContain('bridge™');
    expect(result).toContain('across™');
    expect(result).toContain('valley™');
  });

  it('should not modify script content', () => {
    const html =
      '<html><head></head><body><script>var bridge = "simple";</script></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
    expect(result).not.toContain('simple™');
  });

  it('should not modify style content', () => {
    const html =
      '<html><head></head><body><style>.bridge { margin: 0; }</style></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
    expect(result).not.toContain('margin™');
  });

  it('should not modify code content', () => {
    const html = '<html><head></head><body><code>bridge</code></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
  });

  it('should not modify pre content', () => {
    const html = '<html><head></head><body><pre>bridge</pre></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
  });

  it('should not modify textarea content', () => {
    const html =
      '<html><head></head><body><textarea>bridge</textarea></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
  });

  it('should not modify noscript content', () => {
    const html =
      '<html><head></head><body><noscript>bridge</noscript></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
  });

  it('should handle nested elements', () => {
    const html =
      '<html><head></head><body><p><strong>bridge</strong></p></body></html>';
    const result = service.transform(html);
    expect(result).toContain('<strong>bridge™</strong>');
  });

  it('should not modify HTML attributes', () => {
    const html =
      '<html><head></head><body><a href="bridge" class="bridge">text</a></body></html>';
    const result = service.transform(html);
    expect(result).toContain('href="bridge"');
    expect(result).toContain('class="bridge"');
  });

  it('should skip text nodes inside nested skip tags', () => {
    const html =
      '<html><head></head><body><pre><code>bridge</code></pre></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
  });

  it('should skip text inside deeply nested skip tags', () => {
    const html =
      '<html><head></head><body><div><pre><span>bridge</span></pre></div></body></html>';
    const result = service.transform(html);
    expect(result).not.toContain('bridge™');
  });

  it('should handle empty body', () => {
    const html = '<html><head></head><body></body></html>';
    const result = service.transform(html);
    expect(result).toContain('<body></body>');
  });

  it('should inject SPA patching script', () => {
    const html = '<html><head></head><body></body></html>';
    const result = service.transform(html);
    expect(result).toContain('history.pushState');
    expect(result).toContain('history.replaceState');
    expect(result).toContain('https://example.com');
  });

  it('should inject MutationObserver script for client-side TM', () => {
    const html = '<html><head></head><body></body></html>';
    const result = service.transform(html);
    expect(result).toContain('MutationObserver');
    expect(result).toContain('shouldSkip');
    expect(result).toContain('markText');
  });
});
