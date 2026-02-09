import { Module } from '@nestjs/common';
import { ProxyController } from './proxy.controller';
import { ProxyService } from './proxy.service';
import { UpstreamModule } from '../upstream/upstream.module';
import { RewriteModule } from '../rewrite/rewrite.module';

/**
 * Feature module that wires together the proxy controller, service, and its
 * upstream / rewrite dependencies.
 *
 * @see {@link ProxyController}
 * @see {@link ProxyService}
 */
@Module({
  imports: [UpstreamModule, RewriteModule],
  controllers: [ProxyController],
  providers: [ProxyService],
})
export class ProxyModule {}
