import type { Browser } from '@cloudflare/puppeteer';
import { logError } from '@/utils/loggers';
import { unwrapBingUrl } from './bing';
import { type ExtractedPage, extractContent, withBrowser } from './browser';
import {
  DEFAULT_FORMATS,
  type MapRequest,
  type ScrapeRequest,
  type SearchRequest,
} from './schemas';

/** Shared by the /v1 routes and the MCP tools. */

const SITEMAP_TIMEOUT_MS = 10_000;

/** Returns null when the page cannot be loaded. */
export function scrapePage({ url, ...options }: ScrapeRequest) {
  return withBrowser((browser) => extractContent(browser, url, options));
}

export function searchWeb(request: SearchRequest): Promise<ExtractedPage[]> {
  const formats = request.scrapeOptions?.formats ?? DEFAULT_FORMATS;
  return withBrowser(async (browser) => {
    const urls = await findResultUrls(browser, request.query, request.limit);
    const pages = await Promise.all(
      urls.map((url) =>
        extractContent(browser, url, { formats, timeout: request.timeout }),
      ),
    );
    return pages.filter((page) => page !== null);
  });
}

export async function mapSite(request: MapRequest): Promise<string[]> {
  const [pageLinks, sitemapLinks] = await Promise.all([
    withBrowser((browser) =>
      discoverLinks(browser, request.url, request.includeSubdomains),
    ),
    request.ignoreSitemap ? [] : fetchSitemapLinks(request.url),
  ]);

  const search = request.search?.toLowerCase();
  return [...new Set([...pageLinks, ...sitemapLinks])]
    .filter((link) => !search || link.toLowerCase().includes(search))
    .sort()
    .slice(0, request.limit);
}

async function findResultUrls(browser: Browser, query: string, limit: number) {
  const page = await browser.newPage();
  try {
    // DuckDuckGo serves a bot challenge to Browser Rendering, Bing does not
    await page.goto(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}`,
      { waitUntil: 'domcontentloaded' },
    );
    await page.waitForSelector('li.b_algo h2 a', { timeout: 10_000 });
    const hrefs = await page.evaluate(() =>
      Array.from(
        document.querySelectorAll<HTMLAnchorElement>('li.b_algo h2 a'),
      ).map((anchor) => anchor.href),
    );
    return hrefs
      .map(unwrapBingUrl)
      .filter((url) => url.startsWith('http'))
      .slice(0, limit);
  } catch (error) {
    throw new Error(`Search failed: ${(error as Error).message}`);
  } finally {
    await page.close();
  }
}

async function discoverLinks(
  browser: Browser,
  url: string,
  includeSubdomains: boolean,
): Promise<string[]> {
  const page = await browser.newPage();
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    const hrefs = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a')).map((anchor) => anchor.href),
    );
    const host = new URL(url).hostname;
    return hrefs.flatMap((href) => {
      const link = URL.parse(href);
      if (!link?.protocol.startsWith('http')) {
        return [];
      }
      const inScope =
        link.hostname === host ||
        (includeSubdomains && link.hostname.endsWith(`.${host}`));
      if (!inScope) {
        return [];
      }
      link.hash = '';
      const normalized = link.toString();
      return normalized.endsWith('/') && link.pathname !== '/'
        ? normalized.slice(0, -1)
        : normalized;
    });
  } catch (error) {
    // The sitemap may still have links, so this is not fatal.
    logError(`Link discovery failed for ${url}:`, error);
    return [];
  } finally {
    await page.close();
  }
}

async function fetchSitemapLinks(url: string): Promise<string[]> {
  try {
    const response = await fetch(new URL('/sitemap.xml', url), {
      signal: AbortSignal.timeout(SITEMAP_TIMEOUT_MS),
    });
    if (!response.ok) {
      return [];
    }
    const xml = await response.text();
    return [...xml.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)]
      .map((match) => match[1] ?? '')
      .filter((link) => link.startsWith('http'));
  } catch {
    return [];
  }
}
