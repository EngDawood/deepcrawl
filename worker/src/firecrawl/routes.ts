import { type Context, Hono } from 'hono';
import { z } from 'zod/v4';
import type { AppBindings } from '@/lib/context';
import { logError } from '@/utils/loggers';
import {
  MapRequestSchema,
  ScrapeRequestSchema,
  SearchRequestSchema,
} from './schemas';
import { mapSite, scrapePage, searchWeb } from './service';

/**
 * Firecrawl-compatible v1 API, so Firecrawl SDKs can point at this worker with
 * a deepcrawl JWT as the API key. Auth runs in the global middleware chain.
 */
const firecrawl = new Hono<AppBindings>();

async function parseBody<T extends z.ZodType>(
  c: Context<AppBindings>,
  schema: T,
) {
  return schema.safeParse(await c.req.json().catch(() => undefined));
}

const invalid = (c: Context<AppBindings>, error: z.ZodError) =>
  c.json({ success: false, error: z.prettifyError(error) }, 400);

firecrawl.post('/v1/scrape', async (c) => {
  const body = await parseBody(c, ScrapeRequestSchema);
  if (!body.success) {
    return invalid(c, body.error);
  }
  const page = await scrapePage(body.data);
  if (!page) {
    return c.json({ success: false, error: 'Failed to scrape URL' }, 422);
  }
  const { markdown, html, rawHtml, links, screenshot, metadata } = page;
  return c.json({
    success: true,
    data: { markdown, html, rawHtml, links, screenshot, metadata },
  });
});

firecrawl.post('/v1/search', async (c) => {
  const body = await parseBody(c, SearchRequestSchema);
  if (!body.success) {
    return invalid(c, body.error);
  }
  return c.json({ success: true, data: await searchWeb(body.data) });
});

firecrawl.post('/v1/map', async (c) => {
  const body = await parseBody(c, MapRequestSchema);
  if (!body.success) {
    return invalid(c, body.error);
  }
  return c.json({ success: true, links: await mapSite(body.data) });
});

firecrawl.onError((error, c) => {
  logError('Firecrawl route failed:', error);
  return c.json({ success: false, error: error.message }, 500);
});

export default firecrawl;
