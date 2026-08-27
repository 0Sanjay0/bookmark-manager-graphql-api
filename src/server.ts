import { createSchema, createYoga } from "graphql-yoga";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext } from "./context";
import { resolvers } from "./resolvers";

const typeDefs = readFileSync(join(import.meta.dir, "schema", "schema.graphql"), "utf-8");

export const schema = createSchema({
  typeDefs,
  resolvers,
});

export const yoga = createYoga({
  schema,
  context: createContext,
  graphqlEndpoint: "/graphql",
});

const port = Number(process.env["PORT"] ?? 4000);

if (import.meta.main) {
  Bun.serve({
    port,
    fetch: yoga.fetch,
  });

  console.log(`🔖 Bookmark Manager GraphQL API ready at http://localhost:${port}/graphql`);
}
