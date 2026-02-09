import { Injectable } from '@nestjs/common';
import * as cheerio from 'cheerio';
import type { AnyNode } from 'domhandler';
import { SIX_LETTER_WORD, SKIP_TAGS } from '../common/constants';
import { UrlRewriteService } from './url-rewrite.service';
import { AppConfigService } from '../config/config.service';
import { buildSpaPatchScript } from './spa-patch.script';

const SKIP_TAG_SET = new Set(SKIP_TAGS.map((t) => t.toLowerCase()));

/**
 * Transforms proxied HTML responses by appending a trademark symbol
 * to six-letter words, rewriting upstream URLs to proxy-relative paths,
 * and injecting client-side SPA patching.
 *
 * @see {@link UrlRewriteService}
 * @see {@link buildSpaPatchScript}
 */
@Injectable()
export class HtmlTransformService {
  constructor(
    private readonly urlRewriteService: UrlRewriteService,
    private readonly config: AppConfigService,
  ) {}

  /**
   * Applies all HTML transformations to a complete HTML string and returns
   * the modified markup.
   *
   * @param html - Raw HTML string from the upstream response.
   *
   * @returns The fully transformed HTML string.
   */
  transform(html: string): string {
    const $ = cheerio.load(html);
    const { targetOrigin } = this.config;

    this.applyTrademarkToTextNodes($);
    this.urlRewriteService.rewriteUrls($, targetOrigin);
    this.injectSpaPatching($, targetOrigin);

    return $.html();
  }

  /**
   * Walks every visible text node inside `<body>` and appends the trademark
   * symbol (TM) to each standalone six-letter word, skipping content inside
   * protected tags such as `<script>` or `<code>`.
   *
   * @param $ - Cheerio instance loaded with the HTML document.
   */
  private applyTrademarkToTextNodes($: cheerio.CheerioAPI): void {
    const body = $('body');
    if (body.length === 0) return;

    body
      .find('*')
      .contents()
      .each(function () {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-enum-comparison
        if (this.type !== 'text') return;
        if (this.parent && isInsideSkipTag(this.parent)) return;

        const original = $(this).text();
        SIX_LETTER_WORD.lastIndex = 0;
        const modified = original.replace(SIX_LETTER_WORD, '$&™');

        if (modified !== original) {
          $(this).replaceWith(modified);
        }
      });
  }

  /**
   * Prepends a `<script>` tag to `<head>` that patchesSPA navigation APIs and
   * observes DOM mutations for dynamic trademark application on the client.
   *
   * @param $ - Cheerio instance loaded with the HTML document.
   * @param upstreamOrigin - The upstream origin to strip from client-side URLs.
   */
  private injectSpaPatching(
    $: cheerio.CheerioAPI,
    upstreamOrigin: string,
  ): void {
    $('head').first().prepend(buildSpaPatchScript(upstreamOrigin));
  }
}

/**
 * Walks up the DOM tree from a node to check whether any ancestor is a tag
 * whose content should not be modified (e.g. `<script>`, `<code>`, `<pre>`).
 *
 * @param node - Starting DOM node to check.
 *
 * @returns `true` when the node is inside a skip tag.
 *
 * @see {@link SKIP_TAGS}
 */
function isInsideSkipTag(node: AnyNode): boolean {
  let current: AnyNode | null = node;
  while (current) {
    if ('name' in current && SKIP_TAG_SET.has(current.name.toLowerCase())) {
      return true;
    }
    current = current.parent;
  }
  return false;
}
