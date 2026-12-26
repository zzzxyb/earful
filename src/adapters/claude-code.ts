import { readFileSync } from "node:fs";
import type { Utterance } from "../core/types.ts";

/** JSON that Claude Code pipes to a `Stop` hook on stdin. */
export interface ClaudeHookInput {
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  hook_event_name?: string;
  stop_hook_active?: boolean;
  last_assistant_message?: string;
}

export interface TranscriptExtract {
  question?: string;
  answer: string;
}

const SKIP_PROMPT_PREFIX =
  /^\s*<(command-name|command-message|command-args|local-command-stdout|local-command-stderr|local-command-caveat|bash-stdout|bash-stderr|user-prompt-submit-hook)\b/;

export function cleanUserPrompt(text: string): string {
  return text
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "")
    .replace(/<local-command-caveat>[\s\S]*?<\/local-command-caveat>/g, "")
    .trim();
}

function extractTextBlocks(content: unknown, allowedTypes: string[]): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  for (const block of content) {
    if (!block || typeof block !== "object") continue;
    const b = block as { type?: unknown; text?: unknown };
    if (typeof b.type === "string" && allowedTypes.includes(b.type) && typeof b.text === "string") {
      parts.push(b.text);
    }
  }
  return parts.join("\n");
}

/**
 * Extract the latest (question, final answer) pair from a Claude Code session JSONL file.
 * `type: "user"` records that only contain tool_result blocks are ignored, so they do not
 * reset the current question.
 */
export function parseClaudeTranscript(jsonl: string): TranscriptExtract {
  let question: string | undefined;
  let assistantParts: string[] = [];

  for (const line of jsonl.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let rec: Record<string, unknown>;
    try {
      rec = JSON.parse(trimmed) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!rec || typeof rec !== "object") continue;
    if (rec.isSidechain === true) continue;
    const msg = rec.message as Record<string, unknown> | undefined;
    if (!msg || typeof msg !== "object") continue;
    const role = (msg.role ?? rec.type) as string | undefined;

    if (role === "user") {
      if (rec.isMeta === true || rec.isCompactSummary === true) continue;
      const text = cleanUserPrompt(extractTextBlocks(msg.content, ["text"]));
      if (!text || SKIP_PROMPT_PREFIX.test(text)) continue;
      question = text;
      assistantParts = [];
    } else if (role === "assistant") {
      const text = extractTextBlocks(msg.content, ["text"]).trim();
      if (text) assistantParts.push(text);
    }
  }

  return { question, answer: assistantParts.join("\n\n").trim() };
}

function defaultTranscriptReader(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

/** Convert a Claude Code Stop-hook payload into an Utterance (or null if there is nothing to say). */
export function claudeHookToUtterance(
  rawInput: string,
  transcriptReader: (path: string) => string | null = defaultTranscriptReader,
): Utterance | null {
  let input: ClaudeHookInput;
  try {
    input = JSON.parse(rawInput) as ClaudeHookInput;
  } catch {
    return null;
  }
  if (!input || typeof input !== "object") return null;
  if (input.hook_event_name && input.hook_event_name !== "Stop") return null;

  let question: string | undefined;
  let answer = "";
  if (input.transcript_path) {
    const content = transcriptReader(input.transcript_path);
    if (content) {
      const extracted = parseClaudeTranscript(content);
      question = extracted.question;
      answer = extracted.answer;
    }
  }
  if (!answer && typeof input.last_assistant_message === "string") {
    answer = input.last_assistant_message.trim();
  }
  if (!answer) return null;
  return {
    question,
    answer,
    source: "claude-code",
    sessionId: typeof input.session_id === "string" ? input.session_id : undefined,
  };
}
