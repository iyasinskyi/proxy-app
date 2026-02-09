/**
 * Matches exactly six consecutive ASCII letters that are not part of a longer
 * alphabetical word. Used to locate candidates for the trademark (TM) suffix.
 */
export const SIX_LETTER_WORD = /(?<![A-Za-z])[A-Za-z]{6}(?![A-Za-z])/g;

/**
 * HTML tag names whose text content must not be modified by the trademark
 * rewriter.
 */
export const SKIP_TAGS = [
  'script',
  'style',
  'code',
  'pre',
  'textarea',
  'noscript',
];

/**
 * Response headers stripped from upstream responses to prevent the proxied page
 * from enforcing the upstream site's security policies on the proxy domain.
 */
export const RESPONSE_HEADERS_TO_REMOVE = [
  'content-security-policy',
  'content-security-policy-report-only',
  'strict-transport-security',
  'x-frame-options',
];

/**
 * Mapping of HTML attributes to the element tags that carry URL values
 * requiring rewriting from upstream origin to proxy origin.
 */
export const URL_ATTRIBUTES: Record<string, string[]> = {
  href: ['a', 'link', 'area'],
  src: ['script', 'img', 'iframe', 'source', 'video', 'audio'],
  action: ['form'],
  srcset: ['img', 'source'],
  poster: ['video'],
  data: ['object'],
};

/**
 * Allowlist of incoming request headers forwarded verbatim to the upstream
 * server. Headers not in this list are dropped to minimize information leakage.
 */
export const REQUEST_HEADERS_TO_FORWARD = [
  'user-agent',
  'accept',
  'accept-language',
  'cookie',
  'referer',
  'content-type',
  'content-length',
];
