import type { Utterance } from "../core/types.ts";

/** Payload Codex passes as the final argv item to the program configured in `notify`. */
export interface CodexNotifyPayload {
  type?: string;
  "thread-id"?: string;
  "turn-id"?: string;
  "input-messages"?: unknown;
  "last-assistant-message"?: unknown;
  [key: string]: unknown;
}

function messageText(item: unknown): string {
  if (typeof item === "string") return item;
  if (item && typeof item === "object") {
    const obj = item as Record<string, unknown>;
    for (const key of ["text", "content", "message"]) {
      if (typeof obj[key] === "string") return obj[key] as string;
    }
  }
  return "";
}

export function parseCodexNotify(raw: string): Utterance | null {
  let payload: CodexNotifyPayload;
  try {
    payload = JSON.parse(raw) as CodexNotifyPayload;
  } catch {
    return null;
  }
  if (!payload || typeof payload !== "object") return null;
  if (payload.type && payload.type !== "agent-turn-complete") return null;

  const answerRaw = payload["last-assistant-message"] ?? payload["last_assistant_message"];
  const answer = typeof answerRaw === "string" ? answerRaw.trim() : "";
  if (!answer) return null;

  const inputs = payload["input-messages"] ?? payload["input_messages"];
  let question: string | undefined;
  if (Array.isArray(inputs)) {
    for (let i = inputs.length - 1; i >= 0; i--) {
      const text = messageText(inputs[i]).trim();
      if (text) {
        question = text;
        break;
      }
    }
  }

  const sessionRaw = payload["thread-id"] ?? payload["thread_id"];
  return {
    question,
    answer,
    source: "codex",
    sessionId: typeof sessionRaw === "string" ? sessionRaw : undefined,
  };
}
