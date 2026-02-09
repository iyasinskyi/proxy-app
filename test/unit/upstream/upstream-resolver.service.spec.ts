import { UpstreamResolverService } from '../../../src/upstream/upstream-resolver.service';
import { AppConfigService } from '../../../src/config/config.service';

describe('UpstreamResolverService', () => {
  let service: UpstreamResolverService;

  beforeEach(() => {
    const mockConfig = {
      targetOrigin: 'https://docs.nestjs.com',
      targetHost: 'docs.nestjs.com',
    } as unknown as AppConfigService;
    service = new UpstreamResolverService(mockConfig);
  });

  it('should resolve a path to a full upstream URL', () => {
    const result = service.resolve('/guards');
    expect(result.url).toBe('https://docs.nestjs.com/guards');
    expect(result.origin).toBe('https://docs.nestjs.com');
    expect(result.host).toBe('docs.nestjs.com');
  });

  it('should resolve root path', () => {
    const result = service.resolve('/');
    expect(result.url).toBe('https://docs.nestjs.com/');
  });

  it('should handle path without leading slash', () => {
    const result = service.resolve('guards');
    expect(result.url).toBe('https://docs.nestjs.com/guards');
  });

  it('should preserve query strings', () => {
    const result = service.resolve('/search?q=test');
    expect(result.url).toBe('https://docs.nestjs.com/search?q=test');
  });

  it('should preserve hash fragments', () => {
    const result = service.resolve('/guards#usage');
    expect(result.url).toBe('https://docs.nestjs.com/guards#usage');
  });
});
