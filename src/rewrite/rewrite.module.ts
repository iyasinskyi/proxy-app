import { Module } from '@nestjs/common';
import { HtmlTransformService } from './html-transform.service';
import { UrlRewriteService } from './url-rewrite.service';
import { HeaderRewriteService } from './header-rewrite.service';

/**
 * Bundles all response-rewriting services (HTML transformation, URL rewriting,
 * header rewriting) and exports them for use by the proxy module.
 *
 * @see {@link HtmlTransformService}
 * @see {@link UrlRewriteService}
 * @see {@link HeaderRewriteService}
 */
@Module({
  providers: [HtmlTransformService, UrlRewriteService, HeaderRewriteService],
  exports: [HtmlTransformService, UrlRewriteService, HeaderRewriteService],
})
export class RewriteModule {}
