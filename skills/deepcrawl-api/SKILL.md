---
name: deepcrawl-api
description: Call the deepcrawl worker over HTTP. Use when writing a script, app or curl command against its REST endpoints, pointing a Firecrawl SDK at it, minting a bearer JWT, or debugging a 401.
---

# Deepcrawl HTTP API

Base URL: `https://deepcrawl.dawod.workers.dev`. Every path needs `Authorization: Bearer <JWT>`, `/docs` and `/openapi` included.

## Token

An HS256 JWT signed with the worker's `JWT_SECRET`. Arguments are subject and lifetime in seconds (default 3600):

```bash
JWT_SECRET=... node skills/deepcrawl-api/scripts/mint-jwt.mjs my-app 86400
```

```powershell
$env:JWT_SECRET = Read-Host 'JWT_SECRET' -MaskInput
node skills/deepcrawl-api/scripts/mint-jwt.mjs my-app 86400
```

Cloudflare never shows a stored secret again. When `JWT_SECRET` is unset, ask the user to set it in their own shell, keeping it out of the chat. A lost one has to be replaced on the worker, which invalidates every token and connector session. Single tokens cannot be revoked, so keep lifetimes short.

## Endpoints

**Fetch** endpoints download the HTML: fast, cached, no quota. **Browser** endpoints run the page's JavaScript and spend Browser Rendering quota.

| Call | Kind | Returns |
| --- | --- | --- |
| `GET /read?url=` | fetch | `text/markdown` |
| `POST /read` | fetch | JSON: markdown, metadata, optional HTML, robots, sitemap |
| `GET /links?url=`, `POST /links` | fetch | JSON links; tree with `tree: true` |
| `POST /v1/scrape` | browser | JSON in the requested `formats`, screenshots as base64 PNG |
| `POST /v1/search` | browser | Bing results with page content |
| `POST /v1/map` | browser + sitemap | JSON list of site URLs |
| `GET /logs`, `POST /logs`, `GET /logs/export` | stored | past `/read` and `/links` requests, only while `ENABLE_ACTIVITY_LOGS` is true |

```bash
curl -H "Authorization: Bearer $TOKEN" "https://deepcrawl.dawod.workers.dev/read?url=example.com"
```

`/read` and `/links` accept bare domains; `/v1/*` needs a full http(s) URL.

## Options

- `/read`, `/links`, `/logs`: grep `worker/openapi_orpc.yaml` for the schema (`ReadOptions`, the links options). It is 18k lines.
- `/v1/*`: `worker/src/firecrawl/schemas.ts`. These routes are absent from the OpenAPI spec.

The Firecrawl routes speak v1: give the SDK this base URL as `apiUrl` and the JWT as `apiKey`.

## Failures

| Status | Meaning |
| --- | --- |
| 401 | token missing, expired, or signed with another secret |
| 400 | invalid body |
| 422 from `/v1/scrape` | the page did not load |
| 429 | rate limited |
| 500 from `/read` | often an unsupported file type |

PDFs are unsupported: `/read` returns 500, and `/v1/scrape` returns 200 with empty `markdown`. Check the content, not only the status. `/read` also answers 200 with "No content could be extracted" for JavaScript pages; send those to `/v1/scrape`.
