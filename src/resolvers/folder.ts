import type { Folder } from "@prisma/client";
import type { GraphQLContext } from "../context";
import { assertValidFolderName } from "../lib/validation";

interface CreateFolderArgs {
  input: { name: string };
}

export const folderQueries = {
  folders: async (_parent: unknown, _args: unknown, ctx: GraphQLContext): Promise<Folder[]> => {
    return ctx.prisma.folder.findMany({ orderBy: { createdAt: "desc" } });
  },

  folder: async (
    _parent: unknown,
    args: { id: string },
    ctx: GraphQLContext,
  ): Promise<Folder | null> => {
    return ctx.prisma.folder.findUnique({ where: { id: args.id } });
  },
};

export const folderMutations = {
  createFolder: async (
    _parent: unknown,
    args: CreateFolderArgs,
    ctx: GraphQLContext,
  ): Promise<Folder> => {
    assertValidFolderName(args.input.name);
    return ctx.prisma.folder.create({ data: { name: args.input.name.trim() } });
  },
};

export const folderFieldResolvers = {
  Folder: {
    bookmarks: async (parent: Folder, _args: unknown, ctx: GraphQLContext) => {
      return ctx.prisma.bookmark.findMany({
        where: { folderId: parent.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
    },
  },
};
