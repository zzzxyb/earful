export interface Utterance {
  /** The original question the user asked the AI, if known. */
  question?: string;
  /** The AI's answer text. */
  answer: string;
  /** Where this came from: claude-code, codex, orca, cli, ... */
  source: string;
  /** Upstream session/thread id, if known. */
  sessionId?: string;
  /** Bypass duplicate suppression (manual invocations). */
  force?: boolean;
  /** Reuse the cached script if present (replay). */
  useCache?: boolean;
  /** Do not read or write the script cache. */
  noCache?: boolean;
}

export type SessionStatus =
  | "starting"
  | "summarizing"
  | "speaking"
  | "paused"
  | "done"
  | "error"
  | "cancelled";

export type ChunkState = "pending" | "speaking" | "done" | "skipped";

export type TtsKind = "edge" | "openai" | "azure" | "system" | "none";

export interface ChunkInfo {
  seq: number;
  text: string;
  state: ChunkState;
}

export interface SessionSnapshot {
  id: string;
  source: string;
  sessionId?: string;
  question?: string;
  status: SessionStatus;
  script: string;
  chunks: ChunkInfo[];
  tts: TtsKind;
  llm: "llm" | "fallback" | "cache";
  error?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface HistoryItem {
  id: string;
  source: string;
  sessionId?: string;
  question?: string;
  script: string;
  status: "done" | "error" | "cancelled";
  startedAt: number;
  finishedAt?: number;
  answerHash: string;
  tts?: string;
  llm?: string;
}

export type ControlAction = "pause" | "resume" | "skip" | "stop" | "replay";

export interface RecentSummary {
  id: string;
  source: string;
  question?: string;
  script: string;
  status: string;
  startedAt: number;
  finishedAt?: number;
}

export type EarfulEvent =
  | { type: "snapshot"; current: SessionSnapshot | null; recent: RecentSummary[] }
  | { type: "session:start"; session: SessionSnapshot }
  | { type: "script:delta"; sessionId: string; delta: string }
  | { type: "script:reset"; sessionId: string }
  | { type: "chunk:add"; sessionId: string; seq: number; text: string }
  | { type: "chunk:start"; sessionId: string; seq: number }
  | { type: "chunk:end"; sessionId: string; seq: number }
  | { type: "chunk:skip"; sessionId: string; seq: number }
  | { type: "status"; sessionId: string; status: SessionStatus }
  | { type: "warning"; sessionId?: string; message: string }
  | { type: "session:done"; sessionId: string; snapshot: SessionSnapshot }
  | { type: "session:error"; sessionId: string; message: string }
  | { type: "session:cancelled"; sessionId: string };
