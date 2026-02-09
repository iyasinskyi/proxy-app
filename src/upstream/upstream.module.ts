import { Module } from '@nestjs/common';
import { UpstreamResolverService } from './upstream-resolver.service';
import { UpstreamFetcherService } from './upstream-fetcher.service';

/**
 * Encapsulates upstream communication concerns: URL resolution and HTTP fetching.
 *
 * @see {@link UpstreamResolverService}
 * @see {@link UpstreamFetcherService}
 */
@Module({
  providers: [UpstreamResolverService, UpstreamFetcherService],
  exports: [UpstreamResolverService, UpstreamFetcherService],
})
export class UpstreamModule {}
