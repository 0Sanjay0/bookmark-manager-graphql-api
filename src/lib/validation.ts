import { ValidationError } from "./errors";

const MAX_TAKE = 100;
const DEFAULT_TAKE = 10;

/**
 * Validates a bookmark title: must be present and not empty/whitespace-only.
 */
export function assertValidTitle(title: string): void {
  if (title.trim().length === 0) {
    throw new ValidationError("Bookmark title must not be empty or whitespace-only.");
  }
}

/**
 * Validates a bookmark URL using the platform URL parser. Rejects malformed
 * URLs and anything that isn't http(s).
 */
export function assertValidUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new ValidationError(`"${url}" is not a valid URL.`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ValidationError(`URL must use http or https (got "${parsed.protocol}").`);
  }
}

/**
 * Validates a folder name: must be present and not empty/whitespace-only.
 */
export function assertValidFolderName(name: string): void {
  if (name.trim().length === 0) {
    throw new ValidationError("Folder name must not be empty or whitespace-only.");
  }
}

/**
 * Normalizes and validates the `take` argument for cursor pagination.
 * Falls back to DEFAULT_TAKE when omitted, clamps to [1, MAX_TAKE].
 */
export function normalizeTake(take: number | null | undefined): number {
  if (take === null || take === undefined) {
    return DEFAULT_TAKE;
  }
  if (!Number.isInteger(take) || take <= 0) {
    throw new ValidationError("`take` must be a positive integer.");
  }
  return Math.min(take, MAX_TAKE);
}
