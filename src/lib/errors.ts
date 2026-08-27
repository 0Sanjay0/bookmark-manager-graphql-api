import { GraphQLError } from "graphql";

/**
 * Thrown when user-supplied input fails validation (bad title, bad URL, etc).
 * Surfaces as a GraphQL error with code "BAD_USER_INPUT" instead of an
 * unhandled exception / HTTP 500.
 */
export class ValidationError extends GraphQLError {
  constructor(message: string) {
    super(message, {
      extensions: { code: "BAD_USER_INPUT" },
    });
  }
}

/**
 * Thrown when a referenced entity (folder or bookmark) does not exist.
 * Surfaces as a GraphQL error with code "NOT_FOUND".
 */
export class NotFoundError extends GraphQLError {
  constructor(entity: "Folder" | "Bookmark", id: string) {
    super(`${entity} with id "${id}" was not found.`, {
      extensions: { code: "NOT_FOUND", entity, id },
    });
  }
}
