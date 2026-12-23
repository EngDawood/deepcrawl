/**
 * Bing wraps organic result links in a click-tracking redirect:
 * https://www.bing.com/ck/a?...&u=a1<base64url of the real URL>&...
 * Returns the real URL, or the input unchanged when it is not a wrapper.
 */
export function unwrapBingUrl(href: string): string {
  try {
    const parsed = new URL(href);
    const encoded = parsed.searchParams.get('u');
    if (
      !parsed.hostname.endsWith('bing.com') ||
      parsed.pathname !== '/ck/a' ||
      !encoded?.startsWith('a1')
    ) {
      return href;
    }
    return atob(encoded.slice(2).replace(/-/g, '+').replace(/_/g, '/'));
  } catch {
    return href;
  }
}
