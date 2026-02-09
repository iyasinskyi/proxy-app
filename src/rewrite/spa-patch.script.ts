/**
 * Client-side script injected into proxied HTML pages.
 * Handles SPA patching (history, fetch, XHR) and applies ™ to six-letter words
 * on dynamically added DOM nodes via MutationObserver.
 */
import { SIX_LETTER_WORD, SKIP_TAGS } from '../common/constants';

/**
 * Builds an inline `<script>` tag that, when executed in the browser,
 * patches SPA navigation APIs (`history.pushState`, `history.replaceState`,
 * `fetch`, `XMLHttpRequest.open`) so that upstream-origin URLs are
 * transparently rewritten to proxy-relative paths. It also installs a
 * `MutationObserver` that appends the trademark symbol to six-letter words
 * in any dynamically-inserted DOM text nodes.
 *
 * @param upstreamOrigin - The upstream server origin.
 *
 * @returns A complete `<script>…</script>` string ready
 *   for injection into the HTML `<head>`.
 *
 * @see {@link SIX_LETTER_WORD}
 * @see {@link SKIP_TAGS}
 */
export function buildSpaPatchScript(upstreamOrigin: string): string {
  return `<script>
(() => {
  const UPSTREAM_ORIGIN = ${JSON.stringify(upstreamOrigin)};

  const stripOrigin = (url) =>
    typeof url === 'string' && url.startsWith(UPSTREAM_ORIGIN)
      ? url.slice(UPSTREAM_ORIGIN.length) || '/'
      : url;

  // --- Patch history navigation ---
  const origPush = history.pushState.bind(history);
  const origReplace = history.replaceState.bind(history);

  history.pushState = (state, title, url) =>
    origPush(state, title, stripOrigin(url));

  history.replaceState = (state, title, url) =>
    origReplace(state, title, stripOrigin(url));

  // --- Patch fetch ---
  const origFetch = window.fetch;
  window.fetch = (input, init) =>
    origFetch.call(window, stripOrigin(input), init);

  // --- Patch XHR ---
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    return origOpen.call(this, method, stripOrigin(url), ...rest);
  };

  // --- Trademark logic ---
  const SKIP_TAGS = new Set(${JSON.stringify(SKIP_TAGS)});
  const WORD_REGEX = ${SIX_LETTER_WORD};
  const OBSERVE_OPTIONS = { childList: true, subtree: true, characterData: true };

  const shouldSkip = (node) => {
    for (let el = node.parentElement; el; el = el.parentElement) {
      if (SKIP_TAGS.has(el.tagName.toLowerCase())) return true;
    }
    return false;
  };

  const markText = (node) => {
    if (shouldSkip(node)) return;

    WORD_REGEX.lastIndex = 0;
    if (!WORD_REGEX.test(node.nodeValue)) return;

    WORD_REGEX.lastIndex = 0;
    node.nodeValue = node.nodeValue.replace(WORD_REGEX, '$&\u2122');
  };

  const walk = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) markText(n);
  };

  const observer = new MutationObserver((mutations) => {
    observer.disconnect();

    for (const m of mutations) {
      for (const node of m.addedNodes) {
        if (node.nodeType === Node.TEXT_NODE) markText(node);
        else if (node.nodeType === Node.ELEMENT_NODE) walk(node);
      }

      if (m.type === 'characterData' && m.target.nodeType === Node.TEXT_NODE) {
        markText(m.target);
      }
    }

    observer.observe(document.body, OBSERVE_OPTIONS);
  });

  const init = () => {
    walk(document.body);
    observer.observe(document.body, OBSERVE_OPTIONS);
  };

  document.body
    ? init()
    : document.addEventListener('DOMContentLoaded', init);
})();
</script>`;
}
