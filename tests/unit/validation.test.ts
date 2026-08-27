import { describe, expect, test } from "bun:test";
import { ValidationError } from "../../src/lib/errors";
import { assertValidFolderName, assertValidTitle, assertValidUrl, normalizeTake } from "../../src/lib/validation";

describe("assertValidTitle", () => {
  test("accepts a normal title", () => {
    expect(() => assertValidTitle("My Bookmark")).not.toThrow();
  });

  test("rejects an empty title", () => {
    expect(() => assertValidTitle("")).toThrow(ValidationError);
  });

  test("rejects a whitespace-only title", () => {
    expect(() => assertValidTitle("    ")).toThrow(ValidationError);
  });
});

describe("assertValidUrl", () => {
  test("accepts a valid https URL", () => {
    expect(() => assertValidUrl("https://example.com/page")).not.toThrow();
  });

  test("accepts a valid http URL", () => {
    expect(() => assertValidUrl("http://example.com")).not.toThrow();
  });

  test("rejects a malformed URL", () => {
    expect(() => assertValidUrl("not-a-url")).toThrow(ValidationError);
  });

  test("rejects a non-http(s) scheme", () => {
    expect(() => assertValidUrl("ftp://example.com/file")).toThrow(ValidationError);
  });
});

describe("assertValidFolderName", () => {
  test("accepts a normal name", () => {
    expect(() => assertValidFolderName("Reading List")).not.toThrow();
  });

  test("rejects an empty name", () => {
    expect(() => assertValidFolderName("")).toThrow(ValidationError);
  });
});

describe("normalizeTake", () => {
  test("defaults to 10 when omitted", () => {
    expect(normalizeTake(undefined)).toBe(10);
    expect(normalizeTake(null)).toBe(10);
  });

  test("passes through a valid value", () => {
    expect(normalizeTake(5)).toBe(5);
  });

  test("clamps values above the max to 100", () => {
    expect(normalizeTake(500)).toBe(100);
  });

  test("rejects zero or negative values", () => {
    expect(() => normalizeTake(0)).toThrow(ValidationError);
    expect(() => normalizeTake(-5)).toThrow(ValidationError);
  });

  test("rejects non-integer values", () => {
    expect(() => normalizeTake(1.5)).toThrow(ValidationError);
  });
});
