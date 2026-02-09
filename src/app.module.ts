import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module';
import { ProxyModule } from './proxy/proxy.module';

/**
 * Root application module that aggregates configuration
 * and proxy feature modules.
 *
 * @see {@link AppConfigModule}
 * @see {@link ProxyModule}
 */
@Module({
  imports: [AppConfigModule, ProxyModule],
})
export class AppModule {}
