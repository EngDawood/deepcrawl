import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod/v4';
import {
  MapRequestSchema,
  ScrapeRequestSchema,
  SearchRequestSchema,
} from '@/firecrawl/schemas';
import { mapSite, scrapePage, searchWeb } from '@/firecrawl/service';
import { logError } from '@/utils/loggers';
import {
  CHARACTER_LIMIT,
  MAX_CHARACTER_LIMIT,
  READ_ONLY_OPEN_WORLD,
  structuredResult,
  textResult,
  truncate,
} from '../format';

const SEARCH_CHARACTER_LIMIT = 5000;
const MORE_HINT = 'Call again with a larger max_chars';

const maxChars = (fallback: number) =>
  z.number().int().min(500).max(MAX_CHARACTER_LIMIT).default(fallback);

function browserError(error: unknown) {
  logError('Browser tool failed:', error);
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    ...textResult(
      `Error: ${message.slice(0, 300)}. If this mentions a limit, Browser Rendering is at its quota; wait and retry.`,
    ),
  };
}

/** Tools backed by a real browser (Cloudflare Browser Rendering). */
export function registerBrowserTools(server: McpServer) {
  server.registerTool(
    'deepcrawl_search_web',
    {
      title: 'Search the Web',
      description: `Search the web (Bing) and return the top results, each with its page content as markdown.

Use this when you do not have a URL yet. To read one known page, use deepcrawl_read_url.

Args:
  - query (string): What to search for.
  - limit (number, optional): Results to return, 1-10. Default 5.
  - include_content (boolean, optional): Include page markdown. Default true.
  - max_chars (number, optional): Maximum markdown characters per result. Default ${SEARCH_CHARACTER_LIMIT}.

Returns (JSON): { results: [{ title, url, description, markdown? }] }. Pages that fail to load are left out.`,
      inputSchema: {
        query: z.string().min(1).describe('What to search for.'),
        limit: z.number().int().min(1).max(10).default(5),
        include_content: z.boolean().default(true),
        max_chars: maxChars(SEARCH_CHARACTER_LIMIT),
      },
      annotations: READ_ONLY_OPEN_WORLD,
    },
    async ({ query, limit, include_content, max_chars }) => {
      try {
        const pages = await searchWeb(
          SearchRequestSchema.parse({
            query,
            limit,
            scrapeOptions: { formats: include_content ? ['markdown'] : [] },
          }),
        );
        return structuredResult({
          results: pages.map(({ title, url, description, markdown }) => ({
            title,
            url,
            description,
            ...(markdown !== null && {
              markdown: truncate(markdown, max_chars, MORE_HINT),
            }),
          })),
        });
      } catch (error) {
        return browserError(error);
      }
    },
  );

  server.registerTool(
    'deepcrawl_scrape_page',
    {
      title: 'Scrape Page in a Browser',
      description: `Open a page in a real browser, run its JavaScript, and return it as markdown, optionally with a screenshot.

Slower than deepcrawl_read_url and uses browser quota. Try deepcrawl_read_url first; use this when it returns empty or incomplete content, or when you need a screenshot.

Args:
  - url (string): Full http(s) URL.
  - screenshot (string, optional): "none" (default), "viewport" or "full_page".
  - only_main_content (boolean, optional): Drop nav, header and footer. Default true.
  - wait_for (number, optional): Extra milliseconds to wait for content, up to 30000.
  - max_chars (number, optional): Maximum characters to return. Default ${CHARACTER_LIMIT}.

Returns: the page as markdown text, plus a PNG image when a screenshot is requested.`,
      inputSchema: {
        url: ScrapeRequestSchema.shape.url,
        screenshot: z.enum(['none', 'viewport', 'full_page']).default('none'),
        only_main_content: z.boolean().default(true),
        wait_for: z.number().min(0).max(30_000).default(0),
        max_chars: maxChars(CHARACTER_LIMIT),
      },
      annotations: READ_ONLY_OPEN_WORLD,
    },
    async ({ url, screenshot, only_main_content, wait_for, max_chars }) => {
      try {
        const formats = ['markdown'];
        if (screenshot !== 'none') {
          formats.push(
            screenshot === 'full_page' ? 'screenshot@fullPage' : 'screenshot',
          );
        }
        const page = await scrapePage(
          ScrapeRequestSchema.parse({
            url,
            formats,
            onlyMainContent: only_main_content,
            waitFor: wait_for,
          }),
        );
        if (!page) {
          return browserError(
            new Error('Could not load the page. Check the URL is public'),
          );
        }
        const result = textResult(
          truncate(
            `# ${page.title}\n\nHTTP status: ${page.metadata.statusCode}\n\n${page.markdown ?? ''}`,
            max_chars,
            MORE_HINT,
          ),
        );
        if (page.screenshot) {
          result.content.push({
            type: 'image',
            data: page.screenshot,
            mimeType: 'image/png',
          });
        }
        return result;
      } catch (error) {
        return browserError(error);
      }
    },
  );

  server.registerTool(
    'deepcrawl_map_site',
    {
      title: 'Map Site URLs',
      description: `List a site's URLs from its sitemap.xml plus the links on the given page.

Use this to find pages across a whole site. For the links on one page with details, use deepcrawl_extract_links.

Args:
  - url (string): Full http(s) URL of the site or page.
  - search (string, optional): Keep only URLs containing this text.
  - include_subdomains (boolean, optional): Also keep page links on subdomains. Default false.
  - limit (number, optional): Maximum URLs, 1-5000. Default 200.

Returns (JSON): { count, links }.`,
      inputSchema: {
        url: MapRequestSchema.shape.url,
        search: z.string().optional(),
        include_subdomains: z.boolean().default(false),
        limit: z.number().int().min(1).max(5000).default(200),
      },
      annotations: READ_ONLY_OPEN_WORLD,
    },
    async ({ url, search, include_subdomains, limit }) => {
      try {
        const links = await mapSite(
          MapRequestSchema.parse({
            url,
            search,
            includeSubdomains: include_subdomains,
            limit,
          }),
        );
        return structuredResult({ count: links.length, links });
      } catch (error) {
        return browserError(error);
      }
    },
  );
}
