import { PrismaClient } from "@prisma/client";

// Reuse a single PrismaClient instance (recommended by Prisma to avoid
// exhausting the Postgres connection pool, especially with --watch reloads).
declare global {
  var __prisma: PrismaClient | undefined;
}

export const prisma: PrismaClient = globalThis.__prisma ?? new PrismaClient();

if (process.env["NODE_ENV"] !== "production") {
  globalThis.__prisma = prisma;
}
