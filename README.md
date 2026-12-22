![Project Management API banner](assets/banner.svg)

# Project Management API

A project management REST API built with **Node.js built-in modules only** — `http`, `crypto` and `node:test`. There are **no runtime npm dependencies** to install: clone it, run it, and it works. It covers user registration and login, role-based access (admin/member), projects, tasks, comments, validation, pagination, filtering, sorting and search, all organised in a clean layered architecture.

Version 2.0 adds the company-grade layers around that core: **TypeScript types** with `tsc` typechecking, a **cache layer** (in-memory LRU with a Redis adapter and graceful fallback), a **PostgreSQL schema** with migrations and seed data, **Docker + docker compose** (API + Postgres + Redis), a full **OpenAPI 3.0 specification**, and a **GitHub Actions CI** workflow.

Built by **Aryan Gupta** as a portfolio project demonstrating back-end fundamentals without a framework doing the heavy lifting.

## Features

- **Authentication** — register/login with salted `scrypt` password hashing and opaque bearer tokens that expire (default 24 hours) and can be revoked on logout.
- **Roles & ownership** — `admin` and `member` roles, plus per-project ownership and membership checks on every read and write.
- **Projects** — full CRUD with status (`active`, `on_hold`, `completed`, `archived`) and member lists; deleting a project cascades to its tasks and comments.
- **Tasks** — CRUD nested under projects (and a flat cross-project list), with status, priority, assignee and due date.
- **Comments** — discussion threads on tasks, with author/admin delete rules.
- **List behaviour everywhere** — pagination (`page`, `limit`), filtering (status, priority, assignee…), whitelisted sorting (`sort`, `order`) and text search (`q`).
- **Validation** — declarative schemas that collect *all* field errors and return them in one response.
- **Consistent JSON** — successes use `{ data }` (lists add `pagination`); failures always use `{ error: { code, message, details } }`.
- **Operational basics** — `GET /health`, request logging, 404/405 handling, malformed-JSON and oversized-body protection.
- **Swappable data layer** — in-memory repositories behind a storage-shaped interface, with a production **PostgreSQL schema, migrations and seed** in `db/` ready for the Postgres adapter.
- **Cache layer** — project/task list responses are cached per user in an LRU cache with TTLs, invalidated on every write, behind an interface with a Redis adapter that falls back to memory when Redis is not configured.
- **TypeScript types** — every domain shape in `src/types.ts`, referenced from JSDoc and verified with `npm run typecheck` (`tsc --noEmit`, `checkJs`).
- **OpenAPI 3.0 spec** — all 22 operations documented in `openapi.yaml`.
- **Docker + CI** — multi-stage `Dockerfile`, `docker-compose.yml` with Postgres and Redis healthchecks, and GitHub Actions running typecheck + tests + a container smoke test.
- **Optional demo seed** — one command loads sample users, a project, tasks and a comment.

## Architecture

![Layered architecture diagram](assets/architecture.svg)

```text
Client (curl / fetch / any HTTP client)
        │
        ▼
src/app.js            HTTP server, route matching, pipeline
src/routes/           Route table (method + pattern + auth flag)
        │
        ▼
src/middleware/       Auth (bearer token + roles) · validation
                      request logging · central error handler
        │
        ▼
src/controllers/      Parse input, call a service, shape the response
        │
        ▼
src/services/         Business rules: ownership, roles, cascades,
                      filtering, sorting, pagination
        │                    │
        ▼                    ▼
src/models/           src/cache/   LRU memory cache + Redis adapter
Repository-style      (per-user list caching, write invalidation)
collections (in-memory,
swappable) + serialisers
src/utils/            Errors, HTTP helpers, pagination, passwords
src/types.ts          TypeScript domain types (checked via JSDoc)
db/                   PostgreSQL schema · migrations · demo seed
openapi.yaml          OpenAPI 3.0 specification (22 operations)
```

The rule that keeps it tidy: **each layer only talks to the layer below it.** Controllers contain no business rules, services know nothing about HTTP, and only the models layer knows how data is stored — so swapping the in-memory store for a real database touches one folder.

### Project structure

```text
project-management-api/
├── assets/                  Banner and diagrams used in this README
├── src/
│   ├── server.js            Entry point (port/host, optional seed)
│   ├── app.js               Server factory + router pipeline
│   ├── seed.js              Optional demo data
│   ├── types.ts             TypeScript domain types (single source of truth)
│   ├── routes/index.js      Route table
│   ├── controllers/         auth · project · task · comment
│   ├── services/            auth · project · task · comment
│   ├── cache/               cache.js (LRU) · redisCache.js · index.js
│   ├── models/              store.js (repositories) · serialisers
│   ├── middleware/          auth · validation · error handler · logger
│   └── utils/               errors · http · pagination · password
├── db/
│   ├── schema.sql           Full PostgreSQL schema snapshot
│   ├── migrations/          001_initial.sql · 002_indexes.sql
│   └── seed.sql             Labelled demo data (local only)
├── tests/                   api · cache · pagination suites (node:test)
├── openapi.yaml             OpenAPI 3.0 specification
├── Dockerfile               Multi-stage, non-root, healthcheck
├── docker-compose.yml       API + PostgreSQL + Redis
├── .github/workflows/ci.yml Typecheck + tests + Docker smoke test
├── tsconfig.json
├── .env.example
└── package.json
```

## Tech stack

| Area | Choice |
|---|---|
| Runtime | Node.js 18+ |
| HTTP server | `node:http` (no framework) |
| Password hashing | `node:crypto` scrypt with per-user random salt |
| Tokens | Opaque random bearer tokens, stored server-side with expiry |
| Data layer | In-memory repositories (swappable interface); PostgreSQL 15+ schema + migrations in `db/` |
| Cache | In-memory LRU with TTLs; Redis adapter with graceful memory fallback |
| Types | TypeScript (`src/types.ts`) + JSDoc, verified by `tsc --noEmit` |
| API docs | OpenAPI 3.0 (`openapi.yaml`) |
| Containers | Docker (multi-stage, non-root) + docker compose with Postgres/Redis |
| CI | GitHub Actions — typecheck, tests, Docker build + health smoke test |
| Tests | `node:test` + `node:assert` with real HTTP calls via `fetch` |
| Runtime dependencies | **None** (TypeScript is a devDependency only) |

## Getting started

```bash
git clone <your-fork-url>
cd project-management-api

# No install step — there are no runtime dependencies.
npm start            # http://127.0.0.1:3000
```

Optional configuration (see `.env.example`): `PORT`, `HOST`, `TOKEN_TTL_MS`, `SEED_DEMO`, `LOG_REQUESTS`, `CACHE_TTL_MS`, `CACHE_MAX_ENTRIES`, `REDIS_URL`, `DATABASE_URL`.

For typechecking (the only step that needs an install):

```bash
npm install          # installs the TypeScript devDependency
npm run typecheck    # tsc --noEmit over src/**/*.ts and src/**/*.js (checkJs)
```

### Docker quickstart

The full stack — API, PostgreSQL (schema + demo seed applied on first boot) and Redis, all with healthchecks:

```bash
docker compose up --build     # API on http://127.0.0.1:3000
curl http://127.0.0.1:3000/health
docker compose down -v        # stop and delete the data volumes
```

Or just the API image on its own:

```bash
docker build -t project-management-api .
docker run --rm -p 3000:3000 project-management-api
```

The image is multi-stage, runs as the unprivileged `node` user, and carries a `HEALTHCHECK` against `/health`. Compose credentials are local-development defaults — override them via a local `.env` (see `.env.example`) before running anywhere else. Note the API process itself currently serves from its in-memory store with the cache in memory-fallback mode; `DATABASE_URL`/`REDIS_URL` are wired through compose so the Postgres/Redis adapters drop in without deployment changes.

### Demo data

```bash
npm run seed         # starts the server with sample data loaded
```

Demo logins (local exploration only — never use these anywhere real):

| Email | Password | Role |
|---|---|---|
| `admin@example.com` | `DemoPass123!` | admin |
| `member@example.com` | `DemoPass123!` | member |

## Authentication & roles

![Authentication and request flow](assets/api-flow.svg)

1. **Register or log in** to receive a bearer token.
2. **Send it on every protected request:** `Authorization: Bearer <token>`.
3. Tokens **expire** (default 24 hours, configurable) and are **revoked on logout**.

Roles and ownership rules:

- The **first registered user becomes `admin`** (bootstrap rule, so a fresh deployment always has someone who can manage roles); everyone after that starts as `member`. An admin can promote/demote users via `PATCH /users/:id/role`.
- **Admins** can see and manage everything, list users, and change roles.
- **Members** only see projects they own or belong to. Only a project's owner (or an admin) can update/delete it; tasks can be edited by their creator, assignee, the project owner, or an admin; comments can be deleted by their author or an admin.
- Passwords are never stored or returned in plain text — only a salted scrypt hash is kept, and user responses strip all credential fields.

## API reference

Base URL: `http://127.0.0.1:3000`. All bodies are JSON. 🔒 = bearer token required.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/health` | — | Service status and record counts |
| POST | `/auth/register` | — | Register (`name`, `email`, `password`) → user + token |
| POST | `/auth/login` | — | Log in (`email`, `password`) → user + token |
| POST | `/auth/logout` | 🔒 | Revoke the current token |
| GET | `/users/me` | 🔒 | Current user |
| GET | `/users` | 🔒 admin | List users (paginated, searchable) |
| PATCH | `/users/:id/role` | 🔒 admin | Set a user's role (`admin` \| `member`) |
| POST | `/projects` | 🔒 | Create project (`name`, `description?`, `status?`, `memberIds?`) |
| GET | `/projects` | 🔒 | List visible projects (`q`, `status`, `sort`, `order`, `page`, `limit`) |
| GET | `/projects/:id` | 🔒 | Get one project |
| PATCH | `/projects/:id` | 🔒 owner/admin | Update project |
| DELETE | `/projects/:id` | 🔒 owner/admin | Delete project (cascades to tasks/comments) |
| POST | `/projects/:projectId/tasks` | 🔒 member | Create task (`title`, `description?`, `status?`, `priority?`, `assigneeId?`, `dueDate?`) |
| GET | `/projects/:projectId/tasks` | 🔒 member | List a project's tasks (filter/sort/search/paginate) |
| GET | `/tasks` | 🔒 | List tasks across all visible projects (`projectId`, `status`, `priority`, `assigneeId`, …) |
| GET | `/tasks/:id` | 🔒 member | Get one task |
| PATCH | `/tasks/:id` | 🔒 creator/assignee/owner/admin | Update task |
| DELETE | `/tasks/:id` | 🔒 creator/owner/admin | Delete task (cascades to comments) |
| POST | `/tasks/:taskId/comments` | 🔒 member | Add a comment (`body`) |
| GET | `/tasks/:taskId/comments` | 🔒 member | List comments (oldest first, paginated) |
| DELETE | `/comments/:id` | 🔒 author/admin | Delete a comment |

**Enumerations** — project status: `active`, `on_hold`, `completed`, `archived` · task status: `todo`, `in_progress`, `in_review`, `done` · task priority: `low`, `medium`, `high`, `urgent`.

**List query parameters** — `page` (default 1), `limit` (default 20, max 100), `sort` (whitelisted per endpoint, e.g. `createdAt`, `name`, `title`, `dueDate`), `order` (`asc`/`desc`), `q` (case-insensitive text search).

### Response shapes

```jsonc
// Success
{ "data": { "project": { "id": "…", "name": "Website Relaunch", "status": "active" } } }

// List
{ "data": [ /* … */ ],
  "pagination": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }

// Error (every failure, every endpoint)
{ "error": { "code": "VALIDATION_ERROR", "message": "Validation failed",
             "details": [{ "field": "email", "message": "email must be a valid email address" }] } }
```

Error codes: `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `METHOD_NOT_ALLOWED` (405), `CONFLICT` (409), `INTERNAL_ERROR` (500).

### curl examples

```bash
# 1. Register (first user becomes admin) and capture the token
curl -s -X POST http://127.0.0.1:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"name":"Aryan Gupta","email":"aryan@example.com","password":"Password123!"}'

# 2. Log in
curl -s -X POST http://127.0.0.1:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"aryan@example.com","password":"Password123!"}'

TOKEN="<paste token from the response>"

# 3. Create a project
curl -s -X POST http://127.0.0.1:3000/projects \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"Website Relaunch","description":"Redesign and relaunch the company website."}'

PROJECT_ID="<paste project id>"

# 4. Create a task in the project
curl -s -X POST http://127.0.0.1:3000/projects/$PROJECT_ID/tasks \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"Design homepage mockup","priority":"high","dueDate":"2027-01-15"}'

TASK_ID="<paste task id>"

# 5. Comment on the task
curl -s -X POST http://127.0.0.1:3000/tasks/$TASK_ID/comments \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"body":"First draft is ready for review."}'

# 6. Search, filter, sort and paginate
curl -s "http://127.0.0.1:3000/projects/$PROJECT_ID/tasks?q=design&priority=high&sort=dueDate&order=asc&page=1&limit=10" \
  -H "Authorization: Bearer $TOKEN"
```

## API documentation (OpenAPI)

`openapi.yaml` is a complete OpenAPI 3.0.3 specification: all 22 operations across auth, users, projects, tasks and comments, with request/response schemas, the shared error envelope, pagination parameters and bearer-token security. Point any OpenAPI tool at it, for example:

```bash
npx @redocly/cli preview-docs openapi.yaml   # local docs preview
npx @redocly/cli lint openapi.yaml           # validate the spec
```

## Cache design

List endpoints (`GET /projects`, `GET /tasks`, `GET /projects/:projectId/tasks`) are the hot read path, so their results are cached in `src/cache/`:

- **Interface first** — `get` / `set` / `delete` / `deleteByPrefix` / `clear` / `stats`, all async, typed as `Cache` in `src/types.ts`. Services depend only on this contract.
- **In-memory LRU implementation** (`cache.js`) — bounded size (`CACHE_MAX_ENTRIES`, default 500), per-entry TTL (`CACHE_TTL_MS`, default 30 s), hit/miss/eviction stats, and deep-cloned values so callers can never mutate a cached list.
- **Redis adapter** (`redisCache.js`) — accepts any Redis-style client (`redis`, `ioredis`) with JSON serialisation and `PX` expiry. With no `REDIS_URL`, no client, or a failing client, it **falls back to the memory cache** and logs once: a cache outage must never take the API down. The zero-dependency build runs this fallback path; production wiring is documented in the file header.
- **Per-user keys** — `projects:list:<userId>:<role>:<query>:<filters>`, because list visibility depends on who is asking. Cached results never leak across users, and project access checks run before any task-list cache lookup.
- **Invalidation on writes** — any project write drops `projects:list:` and `tasks:list:` (membership changes alter task visibility); any task write drops `tasks:list:`; role changes drop both. Comment writes do not affect list payloads, so they do not invalidate. The short TTL is a safety net: even a missed invalidation self-heals within 30 seconds.
- **Observability** — `GET /health` reports the cache mode (`memory`, `memory-fallback` or `redis`) and hit/miss stats.

## Database schema (PostgreSQL)

`db/` holds the production persistence design for the repository interface in `src/models/store.js`:

- `db/schema.sql` — the full current schema: `users`, `projects`, `project_members` (membership join table), `tasks`, `comments` and `refresh_tokens`, with foreign keys, cascade rules matching the API behaviour (project → tasks → comments), CHECK constraints mirroring the validation rules and enumerations, `timestamptz` timestamps with `updated_at` triggers, and indexes matched to real query shapes (visible-project lookups, status filters, assignee/due-date partial indexes, comment threads, live-token cleanup).
- `db/migrations/001_initial.sql` + `002_indexes.sql` — the same schema as ordered, transactional migrations for incremental upgrades.
- `db/seed.sql` — labelled, idempotent demo data mirroring `npm run seed` (local development only).

Column names are snake_case and map one-to-one onto the camelCase types in `src/types.ts` (for example `projects.owner_id` ↔ `Project.ownerId`; `Project.memberIds` becomes rows in `project_members`). Passwords are stored as salted scrypt hash + salt, exactly as `src/utils/password.js` produces; refresh tokens are stored only as SHA-256 hashes. Applying the schema:

```bash
psql "$DATABASE_URL" -1 -f db/migrations/001_initial.sql
psql "$DATABASE_URL" -1 -f db/migrations/002_indexes.sql
psql "$DATABASE_URL" -1 -f db/seed.sql        # optional demo data
```

Docker compose does this automatically on first boot via the Postgres init directory.

## Testing

```bash
npm test
```

The suite (48 tests) uses the built-in `node:test` runner across three files:

- `tests/api.test.js` — end-to-end behaviour over **real HTTP requests** against the app bound to an ephemeral port (no mocks of the transport layer): health, registration/login/logout, token expiry, role checks, project/task/comment CRUD, ownership rules, validation errors, pagination/sorting/search, cascade deletes, and error-format behaviour (404/405/malformed JSON).
- `tests/cache.test.js` — LRU eviction, TTL expiry, prefix invalidation, copy-on-read isolation, cache-key separation per user/role/query, the Redis adapter's fallback and injected-client paths, and end-to-end list caching with write invalidation through the HTTP API.
- `tests/pagination.test.js` — unit tests for list-query parsing (clamping, sort whitelisting), search/sort/paginate behaviour, and the declarative validator.

CI (`.github/workflows/ci.yml`) runs `npm run typecheck` and `npm test` on Node 20 and 22, plus a Docker build with a container health-endpoint smoke test.

## Design decisions & limitations

- **In-memory storage** keeps the runtime dependency-free and fast to explore; data resets when the process stops. The repository interface in `src/models/store.js` is the single seam to replace for persistence, and the PostgreSQL schema/migrations for that swap already live in `db/`.
- **Cache invalidation by prefix** favours correctness over hit rate: writes drop whole list namespaces rather than tracking individual keys, and a 30-second TTL bounds staleness even if an invalidation is ever missed.
- **Types without a build step** — the runtime stays plain JavaScript; TypeScript types live in `src/types.ts` and are checked through JSDoc (`checkJs`), so there is no compile step to deploy.
- **Opaque tokens instead of JWTs** make logout/revocation trivial and avoid signing-key management; the trade-off is a server-side lookup per request.
- **First-user-admin bootstrap** is a pragmatic choice for a self-hosted tool; a production system would seed the admin explicitly.
- No rate limiting, email verification or password-reset flow yet (see roadmap).

## Roadmap

- [x] PostgreSQL schema, migrations and seed (`db/`)
- [x] Cache layer with Redis adapter and graceful fallback (`src/cache/`)
- [x] TypeScript types with `tsc` typechecking (`src/types.ts`)
- [x] OpenAPI 3.0 specification (`openapi.yaml`)
- [x] Dockerfile, docker compose stack and CI workflow
- [ ] PostgreSQL repository adapter behind the existing interface (schema ready in `db/`)
- [ ] Refresh-token rotation and per-device session listing (table ready in `db/schema.sql`)
- [ ] Rate limiting on auth endpoints
- [ ] File attachments on tasks
- [ ] Activity log / audit trail per project

## What I learned

- How much a framework quietly does for you — routing, body parsing, error handling — and how to build each piece deliberately with `node:http`.
- Password storage done properly: per-user salts, a slow KDF (scrypt), and constant-time comparison, plus why login errors must not reveal whether an email exists.
- Designing an authorisation model that combines global roles with per-resource ownership and membership, and enforcing it in the service layer rather than scattering checks through controllers.
- Why consistent response envelopes and error codes matter to API consumers, and how collecting all validation errors at once improves the developer experience.
- Testing an API end-to-end with zero tooling: `node:test`, an ephemeral port, and the global `fetch` in modern Node.
- Structuring code so a major component (the database) can be swapped later by keeping a narrow interface at the boundary.
- Cache design trade-offs: per-user keys so visibility rules survive caching, prefix invalidation on writes, TTLs as a staleness safety net, and graceful degradation so a cache outage never becomes an API outage.
- Designing a relational schema that mirrors an in-memory model — join tables for membership, cascade rules that match service behaviour, and indexes chosen from actual query shapes.

## Licence

MIT — see `package.json`. Original code by Aryan Gupta.
