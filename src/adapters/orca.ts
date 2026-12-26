import type { Utterance } from "../core/types.ts";

/** One item from `orca agent list --json` → result.agents[] */
export interface OrcaAgent {
  orcaSessionId: string;
  kind?: string;
  agent?: string;
  state?: string;
  mainAgentState?: string;
  workspace?: string;
  repo?: string;
  title?: string;
  lastAssistantMessage?: string | null;
  updatedAt?: number;
}

/** One item from `orca agent read <id> --json` → result.entries[] */
export interface OrcaEntry {
  kind?: string;
  role?: string;
  text?: string;
  name?: string;
  state?: string;
}

export interface OrcaReadResult {
  orcaSessionId?: string;
  state?: string;
  entries: OrcaEntry[];
}

export function parseOrcaAgentList(stdout: string): OrcaAgent[] {
  try {
    const json = JSON.parse(stdout) as { ok?: boolean; result?: { agents?: unknown } };
    const agents = json?.result?.agents;
    if (!Array.isArray(agents)) return [];
    return agents.filter(
      (a): a is OrcaAgent =>
        Boolean(a) && typeof a === "object" && typeof (a as { orcaSessionId?: unknown }).orcaSessionId === "string",
    );
  } catch {
    return [];
  }
}

export function parseOrcaRead(stdout: string): OrcaReadResult | null {
  try {
    const json = JSON.parse(stdout) as {
      ok?: boolean;
      result?: { orcaSessionId?: string; state?: string; entries?: unknown };
    };
    const result = json?.result;
    if (!result || !Array.isArray(result.entries)) return null;
    return {
      orcaSessionId: typeof result.orcaSessionId === "string" ? result.orcaSessionId : undefined,
      state: typeof result.state === "string" ? result.state : undefined,
      entries: result.entries.filter((e): e is OrcaEntry => Boolean(e) && typeof e === "object"),
    };
  } catch {
    return null;
  }
}

/** Pull the latest assistant reply and the user message before it out of an Orca session transcript. */
export function extractOrcaUtterance(read: OrcaReadResult, meta: { orcaSessionId: string; agent?: string }): Utterance | null {
  const entries = read.entries;
  let assistantIndex = -1;
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.kind === "message" && entry.role === "assistant" && typeof entry.text === "string" && entry.text.trim()) {
      assistantIndex = i;
      break;
    }
  }
  if (assistantIndex < 0) return null;

  const answer = entries[assistantIndex]!.text!.trim();
  let question: string | undefined;
  for (let i = assistantIndex - 1; i >= 0; i--) {
    const entry = entries[i]!;
    if (entry.kind === "message" && entry.role === "user" && typeof entry.text === "string" && entry.text.trim()) {
      question = entry.text.trim();
      break;
    }
  }
  return { question, answer, source: "orca", sessionId: meta.orcaSessionId };
}
