# Bookmark Manager GraphQL API

A GraphQL API for organizing bookmarks into folders, built with Bun, TypeScript
(strict mode), GraphQL Yoga, Prisma, and PostgreSQL.

## Tech Stack

- **Runtime**: Bun
- **Language**: TypeScript (strict mode, no `any`)
- **API**: GraphQL Yoga, schema-first (`src/schema/schema.graphql` + resolvers)
- **Database**: PostgreSQL via Docker Compose
- **ORM**: Prisma

## Setup

Prerequisites: [Bun](https://bun.sh) and [Docker](https://www.docker.com/) installed locally.

```bash
git clone <your-repo-url>
cd bookmark-manager
cp .env.example .env       # defaults already match docker-compose.yml
docker compose up -d       # start Postgres
bun install
bun run gendb              # runs `prisma migrate dev`, applies migrations
bun run dev                # starts the GraphQL server with hot reload
```

The server starts at **http://localhost:4000/graphql** — open it in a browser
for the built-in GraphiQL explorer.

## Environment Variables

Defined in `.env` (see `.env.example`):

| Variable       | Description                                    | Default (matches `docker-compose.yml`)                              |
|----------------|-------------------------------------------------|-----------------------------------------------------------------------|
| `DATABASE_URL` | PostgreSQL connection string used by Prisma      | `postgresql://postgres:postgres@localhost:5432/bookmarks?schema=public` |
| `PORT`         | Port the GraphQL server listens on               | `4000`                                                                 |

## Database

- PostgreSQL runs locally via `docker compose up -d` (see `docker-compose.yml`).
  Data persists in a named Docker volume across restarts.
- Schema is defined in `prisma/schema.prisma`.
- Migrations are generated with Prisma's own tooling — **never** written or
  edited by hand:
  ```bash
  bun run gendb                 # `prisma migrate dev`, for local development
  bunx prisma migrate deploy    # applies existing migrations (e.g. in CI)
  ```
- To inspect data visually: `bunx prisma studio`.

### Data model

- **Folder**: `id`, `name`, `createdAt`, has many `Bookmark`.
- **Bookmark**: `id`, `title`, `url`, `tags: string[]`, `folderId`, `createdAt`,
  belongs to one `Folder` (`onDelete: Cascade` — deleting a folder removes its
  bookmarks too).
- Indexes: `Bookmark.folderId` (filtering by folder), `Bookmark(createdAt, id)`
  (cursor pagination ordering).

## Running Tests

```bash
bun test              # everything (unit + integration)
bun run test:unit     # resolver unit tests only, no database needed
bun run test:integration   # requires Postgres running + migrations applied
```

- **Unit tests** (`tests/unit/`) mock the Prisma client and test resolver
  logic in isolation — validation, not-found handling, and the pagination
  windowing logic — with real assertions on both success and error paths.
- **Integration test** (`tests/integration/`) runs actual GraphQL operations
  through the real schema against a real PostgreSQL database (the one from
  `docker compose up -d`): creating folders/bookmarks, validation errors
  surfacing as GraphQL errors, and a full multi-request cursor-pagination
  walk that visits every row exactly once.

Run the full sanity check (lint + typecheck + test) with:

```bash
bun run sanity
```

## API

All operations are available at `/graphql`. Summary:

### Queries

| Query                                          | Description                                                        |
|-------------------------------------------------|----------------------------------------------------------------------|
| `folders`                                        | All folders, most recently created first.                            |
| `folder(id: ID!)`                                | A single folder with its nested `bookmarks`. Returns `null` if not found. |
| `bookmarks(folderId, search, take, cursor)`      | Paginated bookmarks, optionally filtered by folder and/or title search. |

### Mutations

| Mutation                                    | Description                                             |
|-----------------------------------------------|------------------------------------------------------------|
| `createFolder(input: { name })`               | Creates a folder.                                           |
| `createBookmark(input: { title, url, tags, folderId })` | Creates a bookmark inside a folder.                |
| `updateBookmark(id, input: { title, url, tags })`       | Partially updates a bookmark's fields.             |
| `deleteBookmark(id)`                          | Deletes a bookmark, returns the deleted record.             |
| `moveBookmark(id, folderId)`                  | Moves a bookmark to a different folder.                      |

### Example: paginating through a folder's bookmarks

```graphql
query ($folderId: ID!, $cursor: ID) {
  bookmarks(folderId: $folderId, take: 10, cursor: $cursor) {
    items { id title url tags }
    nextCursor
  }
}
```

Pass the previous response's `nextCursor` as the next request's `cursor`
argument; when `nextCursor` is `null`, you've reached the last page.

### Pagination approach

Bookmarks are ordered by `(createdAt, id)` ascending — `id` is included as a
tie-breaker so the ordering is stable and unique even when multiple bookmarks
share a `createdAt` timestamp (Prisma's `cursor` pagination requires a unique
cursor field). Each request fetches `take + 1` rows using Prisma's native
`cursor`/`skip: 1` pagination:

- If more than `take` rows come back, the extra row is dropped and its
  predecessor's `id` is returned as `nextCursor`.
- If exactly `take` or fewer rows come back, `nextCursor` is `null` —
  there's no next page.

This means pagination correctness doesn't depend on the client tracking an
offset, and pages remain consistent even if rows are inserted between
requests (unlike naive `skip`/`limit` offset pagination).

### Error handling

Validation failures and not-found conditions are thrown as typed errors
(`ValidationError`, `NotFoundError` in `src/lib/errors.ts`) that extend
`GraphQLError`, so they show up as proper `errors[]` entries with an
`extensions.code` (`BAD_USER_INPUT` or `NOT_FOUND`) instead of an unhandled
exception or HTTP 500. Covered cases: empty/whitespace bookmark titles,
malformed bookmark URLs, empty folder names, bookmark/folder not found, and
moving a bookmark to a non-existent folder.

## How I'd Extend This

If this were headed toward production, roughly in priority order:

- **Authentication & authorization**: bookmarks/folders would need an
  `ownerId`, auth middleware (e.g. JWT verified in the Yoga context), and
  resolver-level checks so users can only see/mutate their own data.
- **N+1 queries**: `Folder.bookmarks` and `Bookmark.folder` currently issue
  one query per parent. At real scale I'd add DataLoader-based batching per
  request.
- **Caching**: a CDN/edge cache or Redis-backed response cache for read-heavy
  queries like `folders`, with cache invalidation on mutations.
- **Search improvements**: current search is a `contains`/`ILIKE` substring
  match, fine for a personal bookmark manager but it won't scale to fuzzy or
  ranked search — I'd reach for Postgres full-text search (`tsvector`) first,
  or an external engine (e.g. Meilisearch/Elasticsearch) if search became a
  primary feature.
- **Observability**: structured request logging, tracing (OpenTelemetry)
  around resolvers and Prisma calls, and metrics on query latency/error rates.
- **API versioning**: GraphQL is naturally additive (new fields/types don't
  break existing clients), so I'd lean on deprecation directives (`@deprecated`)
  for evolving fields rather than a versioned endpoint, reserving a new
  endpoint only for genuinely breaking schema changes.
- **Scaling**: the API layer is stateless and can scale horizontally behind a
  load balancer; the bottleneck would be Postgres, so read replicas and
  connection pooling (e.g. PgBouncer) would come before anything fancier.

## Design Decisions & Tradeoffs

- **`folder(id)` returns `null` rather than throwing** when not found, since
  it's a plain lookup query and `null` is the idiomatic GraphQL way to express
  "nothing here" for a nullable field. Mutations that *require* an existing
  entity (`updateBookmark`, `deleteBookmark`, `moveBookmark`) throw a typed
  `NotFoundError` instead, since silently no-oping there would hide bugs.
- **Field resolvers over eager `include`**: `Folder.bookmarks` and
  `Bookmark.folder` are implemented as separate field resolvers rather than
  Prisma `include`s. This keeps resolvers simple and composable, at the cost
  of N+1 queries under nested queries — called out above as the first thing
  I'd fix with DataLoader if this grew.
- **No authentication/authorization, caching, or API versioning** were
  implemented, per the assignment's explicit scope — see "How I'd Extend This"
  for how I'd approach them instead of building them speculatively now.
