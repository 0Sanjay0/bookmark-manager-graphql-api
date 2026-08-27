import { describe, expect, mock, test } from "bun:test";
import { bookmarkMutations, bookmarkQueries } from "../../src/resolvers/bookmark";
import { NotFoundError, ValidationError } from "../../src/lib/errors";
import { createMockContext } from "./mock-context";

const FOLDER_ID = "folder_123";
const now = new Date("2026-01-01T00:00:00.000Z");

describe("createBookmark", () => {
  test("creates a bookmark when input is valid and the folder exists", async () => {
    const ctx = createMockContext();
    ctx.prisma.folder.findUnique = mock(async () => ({
      id: FOLDER_ID,
      name: "Reading",
      createdAt: now,
    })) as never;
    ctx.prisma.bookmark.create = mock(async ({ data }: { data: unknown }) => ({
      id: "bm_1",
      createdAt: now,
      ...(data as Record<string, unknown>),
    })) as never;

    const result = await bookmarkMutations.createBookmark(
      null,
      { input: { title: "  Hello World  ", url: "https://example.com", folderId: FOLDER_ID } },
      ctx,
    );

    expect(result.title).toBe("Hello World"); // trimmed
    expect(result.url).toBe("https://example.com");
    expect(result.folderId).toBe(FOLDER_ID);
    expect(ctx.prisma.bookmark.create).toHaveBeenCalledTimes(1);
  });

  test("rejects an empty title without touching the database", async () => {
    const ctx = createMockContext();

    await expect(
      bookmarkMutations.createBookmark(
        null,
        { input: { title: "   ", url: "https://example.com", folderId: FOLDER_ID } },
        ctx,
      ),
    ).rejects.toThrow(ValidationError);
  });

  test("rejects a malformed URL without touching the database", async () => {
    const ctx = createMockContext();

    await expect(
      bookmarkMutations.createBookmark(
        null,
        { input: { title: "Valid title", url: "not-a-url", folderId: FOLDER_ID } },
        ctx,
      ),
    ).rejects.toThrow(ValidationError);
  });

  test("throws NotFoundError when the target folder does not exist", async () => {
    const ctx = createMockContext();
    ctx.prisma.folder.findUnique = mock(async () => null) as never;

    await expect(
      bookmarkMutations.createBookmark(
        null,
        { input: { title: "Valid title", url: "https://example.com", folderId: "missing" } },
        ctx,
      ),
    ).rejects.toThrow(NotFoundError);
  });
});

describe("moveBookmark", () => {
  test("throws NotFoundError when the bookmark does not exist", async () => {
    const ctx = createMockContext();
    ctx.prisma.bookmark.findUnique = mock(async () => null) as never;

    await expect(
      bookmarkMutations.moveBookmark(null, { id: "missing", folderId: FOLDER_ID }, ctx),
    ).rejects.toThrow(NotFoundError);
  });

  test("throws NotFoundError when the destination folder does not exist", async () => {
    const ctx = createMockContext();
    ctx.prisma.bookmark.findUnique = mock(async () => ({
      id: "bm_1",
      title: "t",
      url: "https://example.com",
      tags: [],
      folderId: "old_folder",
      createdAt: now,
    })) as never;
    ctx.prisma.folder.findUnique = mock(async () => null) as never;

    await expect(
      bookmarkMutations.moveBookmark(null, { id: "bm_1", folderId: "missing" }, ctx),
    ).rejects.toThrow(NotFoundError);
  });

  test("moves the bookmark when both it and the destination folder exist", async () => {
    const ctx = createMockContext();
    ctx.prisma.bookmark.findUnique = mock(async () => ({
      id: "bm_1",
      title: "t",
      url: "https://example.com",
      tags: [],
      folderId: "old_folder",
      createdAt: now,
    })) as never;
    ctx.prisma.folder.findUnique = mock(async () => ({
      id: FOLDER_ID,
      name: "New",
      createdAt: now,
    })) as never;
    ctx.prisma.bookmark.update = mock(async ({ data }: { data: unknown }) => ({
      id: "bm_1",
      title: "t",
      url: "https://example.com",
      tags: [],
      createdAt: now,
      ...(data as Record<string, unknown>),
    })) as never;

    const result = await bookmarkMutations.moveBookmark(
      null,
      { id: "bm_1", folderId: FOLDER_ID },
      ctx,
    );

    expect(result.folderId).toBe(FOLDER_ID);
  });
});

describe("bookmarks query (cursor pagination)", () => {
  test("requests take + 1 rows and reports nextCursor when a further page exists", async () => {
    const rows = Array.from({ length: 4 }, (_, i) => ({
      id: `bm_${i}`,
      title: `Bookmark ${i}`,
      url: "https://example.com",
      tags: [],
      folderId: FOLDER_ID,
      createdAt: now,
    }));

    const ctx = createMockContext();
    ctx.prisma.bookmark.findMany = mock(async () => rows) as never; // 4 rows for take=3

    const page = await bookmarkQueries.bookmarks(null, { take: 3 }, ctx);

    expect(ctx.prisma.bookmark.findMany).toHaveBeenCalledTimes(1);
    const callArgs = (ctx.prisma.bookmark.findMany as ReturnType<typeof mock>).mock.calls[0]?.[0];
    expect(callArgs.take).toBe(4); // take + 1

    expect(page.items).toHaveLength(3);
    expect(page.nextCursor).toBe("bm_2"); // id of the last *returned* item
  });

  test("returns a null nextCursor on the final page", async () => {
    const rows = [
      { id: "bm_0", title: "A", url: "https://example.com", tags: [], folderId: FOLDER_ID, createdAt: now },
    ];

    const ctx = createMockContext();
    ctx.prisma.bookmark.findMany = mock(async () => rows) as never;

    const page = await bookmarkQueries.bookmarks(null, { take: 10 }, ctx);

    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  test("passes the cursor and skip:1 through to Prisma when a cursor is given", async () => {
    const ctx = createMockContext();
    ctx.prisma.bookmark.findMany = mock(async () => []) as never;

    await bookmarkQueries.bookmarks(null, { take: 5, cursor: "bm_9" }, ctx);

    const callArgs = (ctx.prisma.bookmark.findMany as ReturnType<typeof mock>).mock.calls[0]?.[0];
    expect(callArgs.cursor).toEqual({ id: "bm_9" });
    expect(callArgs.skip).toBe(1);
  });

  test("validates the target folder exists before filtering by it", async () => {
    const ctx = createMockContext();
    ctx.prisma.folder.findUnique = mock(async () => null) as never;

    await expect(
      bookmarkQueries.bookmarks(null, { folderId: "missing" }, ctx),
    ).rejects.toThrow(NotFoundError);
  });
});
