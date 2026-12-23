---
name: deepcrawl-dev
description: Change, verify and deploy the deepcrawl worker's code. Use when editing worker/, adding an endpoint or MCP tool, running it locally, or deploying, migrating or setting secrets on Cloudflare.
---

# Deepcrawl dev

Commands live in `package.json` scripts. This file holds what they don't say.

## Layout

- `worker/src/routers/<area>/`: oRPC handlers. `routers/index.ts` is the route table.
- `worker/packages/`: workspace libraries the worker imports as `@deepcrawl/*`. They are bundled into it and never deployed alone.
  - `types`: zod schemas and types shared by contracts, handlers and MCP tools.
  - `contracts`: one oRPC contract per endpoint. Handlers implement contracts.
  - `runtime`: env keys, auth mode and brand settings.
  - `db/db-d1`: D1 schema and migrations for activity logs.
  - `auth`, `db/db-auth`: Better Auth and its Postgres schema, from upstream. Unused at runtime under `AUTH_MODE=jwt`, but the worker still imports their types and helpers, so the build needs them.
  - `typescript-config`: shared tsconfig.
- `worker/src/mcp/`: MCP server mounted at `/mcp` in `app.ts`. One file per area in `tools/`, shared result and error helpers in `format.ts`, shared option schemas (reused from `worker/packages/types`) in `options.ts`.
- `worker/src/firecrawl/`: Firecrawl v1 routes (`/v1/*`) and the browser code behind them. Plain Hono, not oRPC, so they are absent from the OpenAPI spec. `mcp/tools/browser.ts` calls `service.ts` directly. Needs the `BROWSER` binding.
- `worker/openapi_orpc.yaml`: generated. Regenerate with `pnpm -C worker gen:openapi`; hand edits are overwritten.

## Add or change an endpoint

1. Edit the schema in `worker/packages/types`, then the contract in `worker/packages/contracts/src`.
2. Implement the handler in `worker/src/routers/<area>/`, then register it in `routers/index.ts`.
3. `pnpm -C worker gen:openapi`.
4. Done when `pnpm -C worker check` passes (typecheck plus `biome ci`) and the regenerated yaml diff shows the new route.

`pnpm -C worker fix` applies biome formatting.

## Add an MCP tool

1. Register `<verb>_<noun>` (no server prefix, clients add their own) in `worker/src/mcp/tools/`, with a title, a description (args, returns, errors) and annotations. Call the oRPC router in-process through `client`, so auth, caching and logs match the HTTP API.
2. Add it to the server `instructions` in `mcp/server.ts`, saying when to prefer it over its neighbours.
3. Add its row to `skills/deepcrawl-mcp/SKILL.md`, and any new route to `skills/deepcrawl-api/SKILL.md`.
4. Done when `tools/list` on a local worker shows it and a `tools/call` returns real content.

## Run locally

From `worker/`:

```bash
pnpm exec wrangler dev --var JWT_SECRET:dev --var MCP_OAUTH_PASSWORD:local-password-of-24-chars
```

Mint a token with `JWT_SECRET=dev` (see `deepcrawl-api`). The first browser call downloads Chrome. Code passed to `page.evaluate` runs in the page, where the bundler's helpers do not exist: keep it free of named inner functions, and test with `--minify` too, since deploys are minified.

## Deploy

Use the root scripts (`pnpm run deploy`, `pnpm migrate`); bare `pnpm deploy` is a pnpm built-in. `wrangler.jsonc` has no `env.production`, so the `deploy` script inside `worker/` fails against it.

- `pnpm build` is a dry-run bundle; run it before deploying.
- `AUTH_MODE=jwt`. `JWT_SECRET` is a Wrangler secret (`wrangler secret put JWT_SECRET` from `worker/`), never committed. `MCP_OAUTH_PASSWORD` (24+ characters) gates the MCP OAuth consent page and is set the same way; without it `/oauth/authorize` returns 503. `worker/.dev.vars.example` lists secret names only.
- `pnpm migrate` needs `CLOUDFLARE_API_TOKEN` and applies to the remote D1 `DB_V0`.

## Stale docs

`worker/README.md` came from upstream: its `env:bootstrap` step and `--env=production` flags do not apply here. The root `README.md` is current.
