import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppConfigService } from './config/config.service';
import { ProxyExceptionFilter } from './common/filters/proxy-exception.filter';
import { Logger } from '@nestjs/common';

/**
 * Initializes the NestJS application with proxy-specific
 * settings and starts the HTTP server.
 */
async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
  });

  app.useGlobalFilters(new ProxyExceptionFilter());

  const config = app.get(AppConfigService);
  const port = config.port;

  await app.listen(port);
  Logger.log(`Proxy running on port http://localhost:${port}`, 'Bootstrap');
}
void bootstrap();
