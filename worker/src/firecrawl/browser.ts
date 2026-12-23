import { env } from 'cloudflare:workers';
import puppeteer, { type Browser } from '@cloudflare/puppeteer';
import { NodeHtmlMarkdown } from 'node-html-markdown';
import { logError } from '@/utils/loggers';

/** Time given to popups to close before the page is read. */
const POPUP_SETTLE_MS = 1000;

export interface ExtractOptions {
  formats: readonly string[];
  onlyMainContent?: boolean;
  waitFor?: number;
  timeout?: number;
  headers?: Record<string, string>;
}

export interface ExtractedPage {
  title: string;
  description: string;
  url: string;
  markdown: string | null;
  html: string | null;
  rawHtml: string | null;
  links: string[] | null;
  screenshot: string | null;
  metadata: {
    title: string;
    description: string;
    sourceURL: string;
    statusCode: number;
    error: string | null;
  };
}

/** Runs `task` with a fresh Browser Rendering session and always closes it. */
export async function withBrowser<T>(
  task: (browser: Browser) => Promise<T>,
): Promise<T> {
  const browser = await puppeteer.launch(env.BROWSER);
  try {
    return await task(browser);
  } finally {
    await browser.close();
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Renders `url` and returns the requested formats, or null when the page
 * cannot be loaded.
 *
 * Functions passed to `page.evaluate` run in the page, not the worker. Keep
 * them free of named inner functions: the bundler wraps those in a helper that
 * does not exist there.
 */
export async function extractContent(
  browser: Browser,
  url: string,
  options: ExtractOptions,
): Promise<ExtractedPage | null> {
  const {
    formats,
    onlyMainContent = true,
    waitFor,
    timeout,
    headers,
  } = options;
  const wants = (format: string) => formats.includes(format);

  const page = await browser.newPage();
  try {
    if (headers) {
      await page.setExtraHTTPHeaders(headers);
    }

    const response = await page.goto(url, {
      waitUntil: 'domcontentloaded',
      ...(timeout !== undefined && { timeout }),
    });

    // Buttons only, exact label: clicking links could navigate away.
    await page.evaluate(() => {
      for (const button of Array.from(document.querySelectorAll('button'))) {
        const label = (
          button.getAttribute('aria-label') ||
          button.textContent ||
          ''
        )
          .trim()
          .toLowerCase();
        if (label === 'close' || label === '×') {
          button.click();
        }
      }
    });
    await sleep(POPUP_SETTLE_MS + (waitFor ?? 0));

    const { title, description, content } = await page.evaluate(
      (removeSelector: string) => {
        const body = document.body.cloneNode(true) as HTMLElement;
        for (const element of Array.from(
          body.querySelectorAll(removeSelector),
        )) {
          element.remove();
        }
        return {
          title: document.title || 'No title available',
          description:
            document
              .querySelector('meta[name="description"]')
              ?.getAttribute('content') ?? 'No description available',
          content: body.outerHTML,
        };
      },
      onlyMainContent ? 'script, style, nav, header, footer' : 'script, style',
    );

    const links = wants('links')
      ? await page.evaluate(() =>
          Array.from(document.querySelectorAll('a'))
            .map((anchor) => anchor.href)
            .filter((href) => href !== ''),
        )
      : null;

    const fullPage = wants('screenshot@fullPage');
    const screenshot =
      fullPage || wants('screenshot')
        ? await page.screenshot({ encoding: 'base64', fullPage })
        : null;

    return {
      title,
      description,
      url,
      markdown: wants('markdown') ? NodeHtmlMarkdown.translate(content) : null,
      html: wants('html') ? content : null,
      rawHtml: wants('rawHtml') ? await page.content() : null,
      links,
      screenshot,
      metadata: {
        title,
        description,
        sourceURL: url,
        statusCode: response?.status() ?? 0,
        error: null,
      },
    };
  } catch (error) {
    logError(`Content extraction failed for ${url}:`, error);
    return null;
  } finally {
    await page.close();
  }
}
