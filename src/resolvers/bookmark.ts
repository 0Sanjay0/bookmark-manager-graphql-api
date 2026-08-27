import type { Bookmark, Folder, Prisma } from "@prisma/client";
import type { GraphQLContext } from "../context";
import { NotFoundError } from "../lib/errors";
import { assertValidTitle, assertValidUrl, normalizeTake } from "../lib/validation";

interface BookmarkPage {
  items: Bookmark[];
  nextCursor: string | null;
}

interface BookmarksArgs {
  folderId?: string | null;
  search?: string | null;
  take?: number | null;
  cursor?: string | null;
}

interface CreateBookmarkArgs {
  input: {
    title: string;
    url: string;
    tags?: string[] | null;
    folderId: string;
  };
}

interface UpdateBookmarkArgs {
  id: string;
  input: {
    title?: string | null;
    url?: string | null;
    tags?: string[] | null;
  };
}

async function assertFolderExists(ctx: GraphQLContext, folderId: string): Promise<void> {
  const folder = await ctx.prisma.folder.findUnique({ where: { id: folderId } });
  if (!folder) {
    throw new NotFoundError("Folder", folderId);
  }
}

async function findBookmarkOrThrow(ctx: GraphQLContext, id: string): Promise<Bookmark> {
  const bookmark = await ctx.prisma.bookmark.findUnique({ where: { id } });
  if (!bookmark) {
    throw new NotFoundError("Bookmark", id);
  }
  return bookmark;
}

export const bookmarkQueries = {
  bookmarks: async (
    _parent: unknown,
    args: BookmarksArgs,
    ctx: GraphQLContext,
  ): Promise<BookmarkPage> => {
    const take = normalizeTake(args.take);

    if (args.folderId) {
      await assertFolderExists(ctx, args.folderId);
    }

    const where: Prisma.BookmarkWhereInput = {
      ...(args.folderId ? { folderId: args.folderId } : {}),
      ...(args.search
        ? { title: { contains: args.search, mode: "insensitive" as const } }
        : {}),
    };

    // Cursor pagination: order by (createdAt, id) for a stable, unique
    // ordering, fetch one extra row past `take` to know whether another
    // page exists, and use the last returned id as the next cursor.
    const rows = await ctx.prisma.bookmark.findMany({
      where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: take + 1,
      ...(args.cursor ? { cursor: { id: args.cursor }, skip: 1 } : {}),
    });

    const hasNextPage = rows.length > take;
    const items = hasNextPage ? rows.slice(0, take) : rows;
    const last = items[items.length - 1];
    const nextCursor = hasNextPage && last ? last.id : null;

    return { items, nextCursor };
  },
};

export const bookmarkMutations = {
  createBookmark: async (
    _parent: unknown,
    args: CreateBookmarkArgs,
    ctx: GraphQLContext,
  ): Promise<Bookmark> => {
    const { title, url, tags, folderId } = args.input;
    assertValidTitle(title);
    assertValidUrl(url);
    await assertFolderExists(ctx, folderId);

    return ctx.prisma.bookmark.create({
      data: {
        title: title.trim(),
        url,
        tags: tags ?? [],
        folderId,
      },
    });
  },

  updateBookmark: async (
    _parent: unknown,
    args: UpdateBookmarkArgs,
    ctx: GraphQLContext,
  ): Promise<Bookmark> => {
    await findBookmarkOrThrow(ctx, args.id);

    const { title, url, tags } = args.input;
    if (title !== undefined && title !== null) {
      assertValidTitle(title);
    }
    if (url !== undefined && url !== null) {
      assertValidUrl(url);
    }

    return ctx.prisma.bookmark.update({
      where: { id: args.id },
      data: {
        ...(title !== undefined && title !== null ? { title: title.trim() } : {}),
        ...(url !== undefined && url !== null ? { url } : {}),
        ...(tags !== undefined && tags !== null ? { tags } : {}),
      },
    });
  },

  deleteBookmark: async (
    _parent: unknown,
    args: { id: string },
    ctx: GraphQLContext,
  ): Promise<Bookmark> => {
    await findBookmarkOrThrow(ctx, args.id);
    return ctx.prisma.bookmark.delete({ where: { id: args.id } });
  },

  moveBookmark: async (
    _parent: unknown,
    args: { id: string; folderId: string },
    ctx: GraphQLContext,
  ): Promise<Bookmark> => {
    await findBookmarkOrThrow(ctx, args.id);
    await assertFolderExists(ctx, args.folderId);

    return ctx.prisma.bookmark.update({
      where: { id: args.id },
      data: { folderId: args.folderId },
    });
  },
};

export const bookmarkFieldResolvers = {
  Bookmark: {
    folder: async (parent: Bookmark, _args: unknown, ctx: GraphQLContext): Promise<Folder> => {
      // The folderId foreign key is required and enforced by Prisma, so this
      // should always resolve; findUniqueOrThrow makes that guarantee explicit.
      return ctx.prisma.folder.findUniqueOrThrow({ where: { id: parent.folderId } });
    },
  },
};
