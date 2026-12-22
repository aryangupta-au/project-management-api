![Task Manager API banner](assets/banner.svg)

# Task Manager API

A project management REST API built with **Node.js built-in modules only** — `http`, `crypto` and `node:test`. There are **no npm dependencies** to install: clone it, run it, and it works. It covers user registration and login, role-based access (admin/member), projects, tasks, comments, validation, pagination, filtering, sorting and search, all organised in a clean layered architecture.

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
- **Swappable data layer** — in-memory repositories behind a storage-shaped interface, ready to be replaced by SQLite/Postgres/MongoDB.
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
        │
        ▼
src/models/           Repository-style collections (in-memory,
                      swappable) + response serialisers
src/utils/            Errors, HTTP helpers, pagination, passwords
```

The rule that keeps it tidy: **each layer only talks to the layer below it.** Controllers contain no business rules, services know nothing about HTTP, and only the models layer knows how data is stored — so swapping the in-memory store for a real database touches one folder.

### Project structure

```text
task-manager-api/
├── assets/                  Banner and diagrams used in this README
├── src/
│   ├── server.js            Entry point (port/host, optional seed)
│   ├── app.js               Server factory + router pipeline
│   ├── seed.js              Optional demo data
│   ├── routes/index.js      Route table
│   ├── controllers/         auth · project · task · comment
│   ├── services/            auth · project · task · comment
│   ├── models/              store.js (repositories) · serialisers
│   ├── middleware/          auth · validation · error handler · logger
│   └── utils/               errors · http · pagination · password
├── tests/api.test.js        node:test suite (real HTTP, ephemeral port)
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
| Data layer | In-memory repositories (swappable interface) |
| Tests | `node:test` + `node:assert` with real HTTP calls via `fetch` |
| Dependencies | **None** |

## Getting started

```bash
git clone <your-fork-url>
cd task-manager-api

# No install step — there are no dependencies.
npm start            # http://127.0.0.1:3000
```

Optional configuration (see `.env.example`): `PORT`, `HOST`, `TOKEN_TTL_MS`, `SEED_DEMO`, `LOG_REQUESTS`.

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

## Testing

```bash
npm test
```

The suite uses the built-in `node:test` runner and makes **real HTTP requests** against the app bound to an ephemeral port — no mocks of the transport layer. It covers health, registration/login/logout, token expiry, role checks, project/task/comment CRUD, ownership rules, validation errors, pagination/sorting/search, cascade deletes, and error-format behaviour (404/405/malformed JSON).

## Design decisions & limitations

- **In-memory storage** keeps the project dependency-free and fast to explore; data resets when the process stops. The repository interface in `src/models/store.js` is the single seam to replace for persistence.
- **Opaque tokens instead of JWTs** make logout/revocation trivial and avoid signing-key management; the trade-off is a server-side lookup per request.
- **First-user-admin bootstrap** is a pragmatic choice for a self-hosted tool; a production system would seed the admin explicitly.
- No rate limiting, email verification or password-reset flow yet (see roadmap).

## Roadmap

- [ ] Persistent storage adapter (SQLite first, then Postgres) behind the existing repository interface
- [ ] Refresh tokens and per-device session listing
- [ ] Rate limiting on auth endpoints
- [ ] File attachments on tasks
- [ ] Activity log / audit trail per project
- [ ] OpenAPI (Swagger) description generated from the route table
- [ ] Dockerfile and CI workflow running `npm test`

## What I learned

- How much a framework quietly does for you — routing, body parsing, error handling — and how to build each piece deliberately with `node:http`.
- Password storage done properly: per-user salts, a slow KDF (scrypt), and constant-time comparison, plus why login errors must not reveal whether an email exists.
- Designing an authorisation model that combines global roles with per-resource ownership and membership, and enforcing it in the service layer rather than scattering checks through controllers.
- Why consistent response envelopes and error codes matter to API consumers, and how collecting all validation errors at once improves the developer experience.
- Testing an API end-to-end with zero tooling: `node:test`, an ephemeral port, and the global `fetch` in modern Node.
- Structuring code so a major component (the database) can be swapped later by keeping a narrow interface at the boundary.

## Licence

MIT — see `package.json`. Original code by Aryan Gupta.
