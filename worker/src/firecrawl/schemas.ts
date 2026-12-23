import { z } from 'zod/v4';

/** Request bodies of the Firecrawl v1 API, as sent by the Firecrawl SDKs. */

const httpUrl = z.url({ protocol: /^https?$/ });

const PAGE_FORMATS = [
  'markdown',
  'html',
  'rawHtml',
  'links',
  'screenshot',
  'screenshot@fullPage',
] as const;

export const DEFAULT_FORMATS = [
  'markdown',
  'html',
  'rawHtml',
  'links',
] as const;

export const ScrapeRequestSchema = z.object({
  url: httpUrl,
  formats: z
    .enum(PAGE_FORMATS)
    .array()
    .default([...DEFAULT_FORMATS]),
  onlyMainContent: z.boolean().default(true),
  waitFor: z.number().min(0).max(30_000).optional(),
  timeout: z.number().default(60_000),
  headers: z.record(z.string(), z.string()).optional(),
});

export const MapRequestSchema = z.object({
  url: httpUrl,
  search: z.string().optional(),
  ignoreSitemap: z.boolean().default(false),
  includeSubdomains: z.boolean().default(false),
  limit: z.number().int().min(1).max(5000).default(5000),
});

/** `tbs`, `lang`, `country`, `location` and the `extract` format are accepted
 * for SDK compatibility but have no effect. */
export const SearchRequestSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().min(1).max(10).default(5),
  tbs: z.string().optional(),
  lang: z.string().default('en'),
  country: z.string().default('us'),
  location: z.string().optional(),
  timeout: z.number().default(60_000),
  scrapeOptions: z
    .object({
      formats: z
        .enum([...PAGE_FORMATS, 'extract'])
        .array()
        .optional(),
    })
    .optional(),
});

export type ScrapeRequest = z.output<typeof ScrapeRequestSchema>;
export type MapRequest = z.output<typeof MapRequestSchema>;
export type SearchRequest = z.output<typeof SearchRequestSchema>;
