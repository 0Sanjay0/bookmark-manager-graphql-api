import { describe, expect, mock, test } from "bun:test";
import { folderMutations, folderQueries } from "../../src/resolvers/folder";
import { ValidationError } from "../../src/lib/errors";
import { createMockContext } from "./mock-context";

const now = new Date("2026-01-01T00:00:00.000Z");

describe("createFolder", () => {
  test("creates a folder with a trimmed name", async () => {
    const ctx = createMockContext();
    ctx.prisma.folder.create = mock(async ({ data }: { data: { name: string } }) => ({
      id: "f_1",
      name: data.name,
      createdAt: now,
    })) as never;

    const result = await folderMutations.createFolder(null, { input: { name: "  Work  " } }, ctx);

    expect(result.name).toBe("Work");
    expect(ctx.prisma.folder.create).toHaveBeenCalledTimes(1);
  });

  test("rejects an empty folder name without touching the database", async () => {
    const ctx = createMockContext();

    await expect(
      folderMutations.createFolder(null, { input: { name: "   " } }, ctx),
    ).rejects.toThrow(ValidationError);
  });
});

describe("folder query", () => {
  test("returns null when the folder does not exist", async () => {
    const ctx = createMockContext();
    ctx.prisma.folder.findUnique = mock(async () => null) as never;

    const result = await folderQueries.folder(null, { id: "missing" }, ctx);

    expect(result).toBeNull();
  });

  test("returns the folder when it exists", async () => {
    const ctx = createMockContext();
    ctx.prisma.folder.findUnique = mock(async () => ({
      id: "f_1",
      name: "Work",
      createdAt: now,
    })) as never;

    const result = await folderQueries.folder(null, { id: "f_1" }, ctx);

    expect(result?.name).toBe("Work");
  });
});
