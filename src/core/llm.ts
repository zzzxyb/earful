import type { ChatMessage } from "./prompt.ts";
import type { EffectiveLlm } from "./config.ts";

const DONE = Symbol("done");

export interface StreamChatOptions {
  signal?: AbortSignal;
  maxTokens?: number;
  temperature?: number;
  /** Overall deadline for the request, including streaming (ms). */
  timeoutMs?: number;
}

function extractContent(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return "";
  const choice = choices[0] as Record<string, unknown>;
  const delta = choice.delta as Record<string, unknown> | undefined;
  const message = choice.message as Record<string, unknown> | undefined;
  const raw = delta?.content ?? message?.content ?? choice.text;
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw)) {
    return raw
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string") {
          return (part as { text: string }).text;
        }
        return "";
      })
      .join("");
  }
  return "";
}

function parseSseLine(line: string): string | typeof DONE | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return null;
  const data = trimmed.slice(5).trim();
  if (!data) return null;
  if (data === "[DONE]") return DONE;
  try {
    const json = JSON.parse(data);
    if (json && typeof json === "object" && "error" in json) {
      const err = (json as { error?: { message?: string } | string }).error;
      const msg = typeof err === "string" ? err : err?.message || JSON.stringify(err);
      throw new Error(`LLM 返回错误：${msg}`);
    }
    const content = extractContent(json);
    return content || null;
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("LLM 返回错误")) throw err;
    return null; // ignore keep-alives or malformed lines
  }
}

/**
 * Stream a chat completion from any OpenAI-compatible endpoint.
 * Yields text deltas. Throws on HTTP errors, stream errors, or abort.
 */
export async function* streamChat(
  llm: EffectiveLlm,
  messages: ChatMessage[],
  opts: StreamChatOptions = {},
): AsyncGenerator<string, void, unknown> {
  const url = `${llm.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const controller = new AbortController();
  const timeoutMs = opts.timeoutMs ?? 60_000;
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("LLM 请求超时"));
  }, timeoutMs);

  const onAbort = () => controller.abort(opts.signal?.reason ?? new Error("aborted"));
  if (opts.signal) {
    if (opts.signal.aborted) controller.abort(opts.signal.reason);
    else opts.signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${llm.apiKey}`,
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model: llm.model,
          messages,
          stream: true,
          temperature: opts.temperature ?? 0.4,
          max_tokens: opts.maxTokens ?? 1000,
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (opts.signal?.aborted) throw abortError(opts.signal.reason);
      if (timedOut) throw new Error("LLM 请求超时，请检查网络或换一个更快的模型");
      throw new Error(`无法连接大模型服务：${err instanceof Error ? err.message : String(err)}`);
    }

    if (!res.ok) {
      let detail = "";
      try {
        detail = (await res.text()).slice(0, 400).replace(/\s+/g, " ");
      } catch {
        // ignore
      }
      const hint =
        res.status === 401 || res.status === 403
          ? "（API Key 可能无效）"
          : res.status === 404
            ? "（请检查 Base URL 和模型名）"
            : "";
      throw new Error(`LLM 请求失败：HTTP ${res.status}${hint}${detail ? " · " + detail : ""}`);
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json") || !res.body) {
      // Server ignored stream:true and returned a normal completion.
      const json = await res.json().catch(() => null);
      const content = extractContent(json);
      if (content) yield content;
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf("\n")) >= 0) {
          const line = buffer.slice(0, newlineIndex).replace(/\r$/, "");
          buffer = buffer.slice(newlineIndex + 1);
          const parsed = parseSseLine(line);
          if (parsed === DONE) return;
          if (parsed) yield parsed;
        }
      }
      // Flush a trailing line without newline.
      if (buffer.trim()) {
        const parsed = parseSseLine(buffer);
        if (parsed && parsed !== DONE) yield parsed;
      }
    } catch (err) {
      if (opts.signal?.aborted) throw abortError(opts.signal.reason);
      if (timedOut) throw new Error("LLM 流式响应超时");
      throw new Error(`读取大模型响应失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      try {
        await reader.cancel();
      } catch {
        // ignore
      }
    }
  } finally {
    clearTimeout(timer);
    if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
  }
}

function abortError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  const err = new Error("aborted");
  err.name = "AbortError";
  return err;
}
