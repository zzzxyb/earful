import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { trayPidPath } from "../src/core/config.ts";
import { isTrayRunning, readTrayPid, trayCommandJson } from "../src/tray/index.ts";

let dir: string;
let savedHome: string | undefined;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "earful-tray-"));
  savedHome = process.env.EARFUL_HOME;
  process.env.EARFUL_HOME = dir;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.EARFUL_HOME;
  else process.env.EARFUL_HOME = savedHome;
  rmSync(dir, { recursive: true, force: true });
});

describe("tray pid handling", () => {
  test("missing pid file means not running", () => {
    expect(readTrayPid()).toBeNull();
    expect(isTrayRunning()).toBeNull();
  });

  test("stale pid is ignored, live pid is reported", () => {
    writeFileSync(trayPidPath(), "999999\n");
    expect(readTrayPid()).toBe(999999);
    expect(isTrayRunning()).toBeNull();

    writeFileSync(trayPidPath(), String(process.pid) + "\n");
    expect(isTrayRunning()).toBe(process.pid);
  });
});

describe("trayCommandJson", () => {
  test("encodes the current command line as a JSON string array", () => {
    const parsed = JSON.parse(trayCommandJson()) as unknown;
    expect(Array.isArray(parsed)).toBe(true);
    const arr = parsed as string[];
    expect(arr.length).toBeGreaterThanOrEqual(1);
    expect(typeof arr[0]).toBe("string");
    expect(arr[0]!.length).toBeGreaterThan(0);
  });
});
