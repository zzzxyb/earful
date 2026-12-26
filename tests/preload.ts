import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Keep every test run away from the user's real ~/.earful (logs, config, cache).
const dir = mkdtempSync(join(tmpdir(), "earful-test-home-"));
process.env.EARFUL_HOME = dir;
process.on("exit", () => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    // best effort
  }
});
