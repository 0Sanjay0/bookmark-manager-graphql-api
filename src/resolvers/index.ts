import { bookmarkFieldResolvers, bookmarkMutations, bookmarkQueries } from "./bookmark";
import { folderFieldResolvers, folderMutations, folderQueries } from "./folder";
import { scalarResolvers } from "./scalars";

export const resolvers = {
  ...scalarResolvers,
  Query: {
    ...folderQueries,
    ...bookmarkQueries,
  },
  Mutation: {
    ...folderMutations,
    ...bookmarkMutations,
  },
  ...folderFieldResolvers,
  ...bookmarkFieldResolvers,
};
