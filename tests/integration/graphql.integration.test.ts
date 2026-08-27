/**
 * Integration test - runs the actual GraphQL schema/resolvers against a
 * real PostgreSQL database (the one started via `docker compose up -d`),
 * using the real @prisma/client. No mocking.
 *
 * Requires:
 *   - DATABASE_URL pointing at a running Postgres instance
 *   - Migrations already applied (`bun run gendb`)
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { graphql } from "graphql";
import { schema } from "../../src/server";
import { prisma } from "../../src/lib/prisma";

// Unique per test run so repeated runs never collide with leftover data.
const RUN_ID = `test-${Date.now()}`;

async function run(source: string, variableValues?: Record<string, unknown>) {
  return graphql({ schema, source, contextValue: { prisma }, variableValues });
}

let folderId: string;

beforeAll(async () => {
  // Sanity-check the DB connection fails loudly (not with a vague timeout)
  // if Postgres isn't reachable, e.g. `docker compose up -d` wasn't run.
  await prisma.$connect();
});

afterAll(async () => {
  // Clean up everything this test created. Deleting the folder cascades to
  // its bookmarks (see `onDelete: Cascade` in prisma/schema.prisma).
  await prisma.folder.deleteMany({ where: { name: { startsWith: RUN_ID } } });
  await prisma.$disconnect();
});

describe("Bookmark Manager GraphQL API (real Postgres)", () => {
  test("createFolder persists a real row in Postgres", async () => {
    const result = await run(
      `mutation ($name: String!) {
        createFolder(input: { name: $name }) { id name }
      }`,
      { name: `${RUN_ID}-folder` },
    );

    expect(result.errors).toBeUndefined();
    const created = result.data?.["createFolder"] as { id: string; name: string };
    expect(created.name).toBe(`${RUN_ID}-folder`);
    folderId = created.id;

    // Confirm it's really in Postgres, independent of the resolver we just used.
    const row = await prisma.folder.findUnique({ where: { id: folderId } });
    expect(row).not.toBeNull();
  });

  test("createBookmark validation errors surface as GraphQL errors, not 500s", async () => {
    const result = await run(
      `mutation ($folderId: ID!) {
        createBookmark(input: { title: "   ", url: "https://example.com", folderId: $folderId }) { id }
      }`,
      { folderId },
    );

    expect(result.errors).toBeDefined();
    expect(result.errors?.[0]?.extensions?.["code"]).toBe("BAD_USER_INPUT");
  });

  test("createBookmark rejects a malformed URL", async () => {
    const result = await run(
      `mutation ($folderId: ID!) {
        createBookmark(input: { title: "Valid", url: "not-a-url", folderId: $folderId }) { id }
      }`,
      { folderId },
    );

    expect(result.errors).toBeDefined();
    expect(result.errors?.[0]?.extensions?.["code"]).toBe("BAD_USER_INPUT");
  });

  test("moveBookmark to a non-existent folder returns a NOT_FOUND GraphQL error", async () => {
    const created = await run(
      `mutation ($folderId: ID!) {
        createBookmark(input: { title: "Movable", url: "https://example.com", folderId: $folderId }) { id }
      }`,
      { folderId },
    );
    const bookmarkId = (created.data?.["createBookmark"] as { id: string }).id;

    const result = await run(
      `mutation ($id: ID!) {
        moveBookmark(id: $id, folderId: "does-not-exist") { id }
      }`,
      { id: bookmarkId },
    );

    expect(result.errors).toBeDefined();
    expect(result.errors?.[0]?.extensions?.["code"]).toBe("NOT_FOUND");
  });

  test("cursor pagination walks the full set exactly once, across multiple requests", async () => {
    // Seed 5 bookmarks in a fresh folder dedicated to this test.
    const folder = await prisma.folder.create({ data: { name: `${RUN_ID}-pagination` } });
    const titles = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"];
    for (const title of titles) {
      await prisma.bookmark.create({
        data: { title, url: "https://example.com", folderId: folder.id },
      });
    }

    const seen: string[] = [];
    let cursor: string | null = null;

    for (let pageCount = 0; pageCount < 10; pageCount++) {
      const result: Awaited<ReturnType<typeof run>> = await run(
        `query ($folderId: ID!, $cursor: ID) {
          bookmarks(folderId: $folderId, take: 2, cursor: $cursor) {
            items { id title }
            nextCursor
          }
        }`,
        { folderId: folder.id, cursor },
      );

      expect(result.errors).toBeUndefined();
      const page = result.data?.["bookmarks"] as {
        items: { id: string; title: string }[];
        nextCursor: string | null;
      };

      for (const item of page.items) seen.push(item.title);
      cursor = page.nextCursor;
      if (!cursor) break;
    }

    // Every bookmark seen exactly once, none skipped, none duplicated.
    expect(seen.sort()).toEqual([...titles].sort());
    expect(new Set(seen).size).toBe(titles.length);
  });

  test("search filters bookmarks by a case-insensitive title substring", async () => {
    const folder = await prisma.folder.create({ data: { name: `${RUN_ID}-search` } });
    await prisma.bookmark.create({
      data: { title: "Learn GraphQL", url: "https://example.com", folderId: folder.id },
    });
    await prisma.bookmark.create({
      data: { title: "Learn Prisma", url: "https://example.com", folderId: folder.id },
    });
    await prisma.bookmark.create({
      data: { title: "Cooking recipes", url: "https://example.com", folderId: folder.id },
    });

    const result = await run(
      `query ($folderId: ID!) {
        bookmarks(folderId: $folderId, search: "learn") { items { title } }
      }`,
      { folderId: folder.id },
    );

    const page = result.data?.["bookmarks"] as { items: { title: string }[] };
    expect(page.items.map((b) => b.title).sort()).toEqual(["Learn GraphQL", "Learn Prisma"]);
  });
});
