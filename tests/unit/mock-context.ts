import { mock } from "bun:test";
import type { GraphQLContext } from "../../src/context";

/**
 * Builds a fake GraphQLContext whose `prisma` client is a set of bun mock
 * functions. Each test overrides only the methods it needs; unused methods
 * throw loudly if accidentally called, which helps catch resolvers doing
 * unexpected extra queries.
 */
export function createMockContext(): GraphQLContext {
  const notImplemented = (name: string) =>
    mock(() => {
      throw new Error(`Unexpected call to prisma.${name} in this test`);
    });

  const prisma = {
    folder: {
      findMany: notImplemented("folder.findMany"),
      findUnique: notImplemented("folder.findUnique"),
      findUniqueOrThrow: notImplemented("folder.findUniqueOrThrow"),
      create: notImplemented("folder.create"),
    },
    bookmark: {
      findMany: notImplemented("bookmark.findMany"),
      findUnique: notImplemented("bookmark.findUnique"),
      create: notImplemented("bookmark.create"),
      update: notImplemented("bookmark.update"),
      delete: notImplemented("bookmark.delete"),
    },
    // `any` is used only here, to coerce a partial mock into the shape of
    // PrismaClient for tests. Resolvers themselves are fully typed against
    // the real PrismaClient - see src/resolvers/*.ts.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;

  return { prisma };
}
