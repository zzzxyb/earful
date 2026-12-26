import { describe, expect, test } from "bun:test";
import { findBinary } from "../src/core/proc.ts";

describe("findBinary", () => {
  test("accepts an absolute path to an existing executable", () => {
    expect(findBinary(process.execPath)).toBe(process.execPath);
  });

  test("finds bun on PATH without spawning processes", () => {
    const found = findBinary("bun");
    expect(found).not.toBeNull();
    expect(found!.toLowerCase()).toContain("bun");
  });

  test("returns null for binaries that do not exist", () => {
    expect(findBinary("earful-definitely-not-installed-xyz")).toBeNull();
    expect(findBinary("/definitely/not/a/real/binary")).toBeNull();
  });
});
