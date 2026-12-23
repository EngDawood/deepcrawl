# deepcrawl worker

Self-hosted [Deepcrawl](https://github.com/lumpinif/deepcrawl) API worker (`worker`) with the packages it needs to build. Deployed to Cloudflare Workers in `jwt` auth mode.

## Layout

- `worker`: the worker. Config is in `wrangler.jsonc` (D1 `DB_V0`, two KV namespaces, Browser Rendering `BROWSER`, `AUTH_MODE=jwt`).
- `worker/packages/*`: workspace libraries the worker imports as `@deepcrawl/*` and bundles.
- `skills/`: agent skills. `deepcrawl-mcp` for using the MCP tools, `deepcrawl-api` for calling the HTTP API, `deepcrawl-dev` for changing and deploying the code.

## Usage

```bash
pnpm install
pnpm typecheck
pnpm build     # dry-run bundle to worker/dist
pnpm migrate   # apply D1 migrations (needs CLOUDFLARE_API_TOKEN)
pnpm run deploy
```

`JWT_SECRET` is a Wrangler secret and is not stored in this repo:

```bash
cd worker && pnpm exec wrangler secret put JWT_SECRET
```

Clients send `Authorization: Bearer <token>`, an HS256 JWT signed with that secret and carrying `sub`, `iat` and `exp`.

## Firecrawl-compatible API

`POST /v1/scrape`, `/v1/search` and `/v1/map` accept Firecrawl v1 requests and run in a real browser through Cloudflare Browser Rendering. Point a Firecrawl SDK at this worker and use a JWT as its API key. The same features are MCP tools at `/mcp`: `scrape_page`, `search_web`, `map_site`.

`/read` and `/links` use a plain fetch and no browser quota, so prefer them for pages that do not need JavaScript.

## Future features

- **PDF reading, including Arabic.** Not supported today: `/read` returns an error and `/v1/scrape` returns empty content. Tests in December 2026 found that extracting the text layer is not enough for Arabic:
  - Cloudflare `ai/tomarkdown` and `unpdf` both returned reversed text for an Arabic PDF made by Chrome. `ai/tomarkdown` returned nothing for a scanned one.
  - An Arabic journal PDF made by Word has a damaged text layer, so `unpdf` and `pdftotext` both read wrong letters (`الصمود` became `الصاألك`). `ai/tomarkdown` was not tested on that file.
  - Next idea, untested: render each page to an image and have a vision model transcribe it.

Upstream project: MIT licensed, see `LICENSE`. `worker/src/firecrawl` is adapted from [workers-firecrawl](https://github.com/G4brym/workers-firecrawl), also MIT, see `worker/src/firecrawl/LICENSE`.
