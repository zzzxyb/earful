import { extractOrcaUtterance, parseOrcaAgentList, parseOrcaRead, type OrcaAgent, type OrcaReadResult } from "../adapters/orca.ts";
import { errorMessage, logLine } from "../core/log.ts";
import { findBinary, runCapture } from "../core/proc.ts";
import type { Utterance } from "../core/types.ts";

export function resolveOrcaBin(): string | null {
  const env = process.env.EARFUL_ORCA_BIN;
  if (env) return env;
  const extra: string[] = [];
  if (process.platform === "darwin") {
    extra.push("/Applications/Orca.app/Contents/Resources/bin/orca");
  } else if (process.platform === "linux") {
    extra.push("/opt/Orca/resources/bin/orca", "/usr/local/bin/orca", "/usr/bin/orca");
  } else if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    extra.push(`${process.env.LOCALAPPDATA}\\Programs\\Orca\\resources\\bin\\orca.exe`);
    extra.push(`${process.env.LOCALAPPDATA}\\Programs\\Orca\\resources\\bin\\orca.cmd`);
  }
  return findBinary("orca", extra);
}

export class OrcaClient {
  constructor(private readonly bin: string) {}

  async listAgents(): Promise<OrcaAgent[]> {
    const res = await runCapture(this.bin, ["agent", "list", "--json"], 8000);
    if (res.code !== 0) {
      throw new Error(`orca agent list 失败：${(res.stderr || res.error || `exit ${res.code}`).slice(0, 200)}`);
    }
    return parseOrcaAgentList(res.stdout);
  }

  async readSession(orcaSessionId: string, limit = 12): Promise<OrcaReadResult | null> {
    const res = await runCapture(
      this.bin,
      ["agent", "read", `orca_session_id:${orcaSessionId}`, "--limit", String(limit), "--json"],
      8000,
    );
    if (res.code !== 0) {
      throw new Error(`orca agent read 失败：${(res.stderr || res.error || `exit ${res.code}`).slice(0, 200)}`);
    }
    return parseOrcaRead(res.stdout);
  }
}

export interface OrcaClientLike {
  listAgents(): Promise<OrcaAgent[]>;
  readSession(orcaSessionId: string, limit?: number): Promise<OrcaReadResult | null>;
}

export interface OrcaWatcherOptions {
  client: OrcaClientLike;
  pollMs: number;
  onUtterance: (utterance: Utterance) => void | Promise<void>;
  log?: (message: string) => void;
}

interface SeenState {
  updatedAt?: number;
  state?: string;
}

/**
 * Polls `orca agent list --json` and speaks a session when it transitions to done.
 * Already-finished sessions present at startup are recorded as a baseline and skipped.
 */
export class OrcaWatcher {
  private readonly seen = new Map<string, SeenState>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private polling = false;
  private errorLoggedAt = 0;

  constructor(private readonly opts: OrcaWatcherOptions) {}

  start(): void {
    if (this.timer) return;
    void this.poll();
    this.timer = setInterval(() => void this.poll(), this.opts.pollMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async poll(): Promise<void> {
    if (this.polling) return;
    this.polling = true;
    try {
      const agents = await this.opts.client.listAgents();
      for (const agent of agents) {
        const id = agent.orcaSessionId;
        const updatedAt = typeof agent.updatedAt === "number" ? agent.updatedAt : undefined;
        const state = agent.state ?? agent.mainAgentState;
        const prev = this.seen.get(id);
        if (!prev) {
          // First time we see this session: baseline only, never speak old completions.
          this.seen.set(id, { updatedAt, state });
          continue;
        }
        this.seen.set(id, { updatedAt, state });
        if (state !== "done") continue;
        const unchanged =
          prev.state === state &&
          ((updatedAt !== undefined && prev.updatedAt !== undefined && updatedAt === prev.updatedAt) ||
            (updatedAt === undefined && prev.updatedAt === undefined));
        if (unchanged) continue;

        try {
          const read = await this.opts.client.readSession(id);
          if (!read) {
            this.opts.log?.(`orca read returned no entries for ${id}`);
            continue;
          }
          const utterance = extractOrcaUtterance(read, { orcaSessionId: id, agent: agent.agent });
          if (utterance) await this.opts.onUtterance(utterance);
        } catch (err) {
          // Let the next poll retry this completion.
          this.seen.set(id, prev);
          this.opts.log?.(`orca read failed for ${id}: ${errorMessage(err)}`);
        }
      }
    } catch (err) {
      const now = Date.now();
      if (now - this.errorLoggedAt > 60_000) {
        this.errorLoggedAt = now;
        this.opts.log?.(`orca poll failed: ${errorMessage(err)}`);
      }
    } finally {
      this.polling = false;
    }
  }
}

export function createOrcaWatcher(opts: {
  pollMs: number;
  onUtterance: (utterance: Utterance) => void | Promise<void>;
}): OrcaWatcher | null {
  const bin = resolveOrcaBin();
  if (!bin) return null;
  return new OrcaWatcher({
    client: new OrcaClient(bin),
    pollMs: opts.pollMs,
    onUtterance: opts.onUtterance,
    log: (message) => logLine(message),
  });
}
