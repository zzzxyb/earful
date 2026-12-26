import { toSpeakable } from "./text.ts";

export interface ChunkerOptions {
  /** Soft maximum length (in characters) of a single spoken chunk. */
  maxLen?: number;
  /** Minimum length before a comma/space can be used as a fallback split. */
  minSplitLen?: number;
}

const HARD_ENDERS = "。！？!?；;";
const CLOSERS = "”’」』）)\"'";
const SOFT_BREAKS = "，,、：: \t";

/**
 * Streaming sentence splitter: feed it deltas from an LLM, get back speakable chunks
 * as soon as a sentence boundary (or a reasonable length) is reached.
 */
export class StreamingSentenceChunker {
  private buffer = "";
  private readonly maxLen: number;
  private readonly minSplitLen: number;

  constructor(opts: ChunkerOptions = {}) {
    this.maxLen = opts.maxLen ?? 90;
    this.minSplitLen = opts.minSplitLen ?? 24;
  }

  push(delta: string): string[] {
    if (!delta) return [];
    this.buffer += delta;
    const out: string[] = [];
    this.drain(out, false);
    return out;
  }

  flush(): string[] {
    const out: string[] = [];
    this.drain(out, true);
    const rest = this.buffer;
    this.buffer = "";
    this.emit(rest, out, true);
    return out;
  }

  private emit(raw: string, out: string[], force = false): void {
    const cleaned = toSpeakable(raw);
    if (!cleaned) return;
    if (!/[\p{L}\p{N}]/u.test(cleaned)) return;
    if (!force && cleaned.length < 1) return;
    out.push(cleaned);
  }

  private drain(out: string[], final: boolean): void {
    let guard = 0;
    while (this.buffer.length > 0 && guard++ < 500) {
      const boundary = this.findBoundary(final);
      if (boundary > 0) {
        const raw = this.buffer.slice(0, boundary);
        this.buffer = this.buffer.slice(boundary);
        this.emit(raw, out);
        continue;
      }
      if (this.buffer.length > this.maxLen) {
        const cut = this.findSoftCut();
        const raw = this.buffer.slice(0, cut);
        this.buffer = this.buffer.slice(cut);
        this.emit(raw, out);
        continue;
      }
      break;
    }
  }

  /** Returns end index (exclusive) of the first complete sentence, or 0. */
  private findBoundary(final: boolean): number {
    const buf = this.buffer;
    for (let i = 0; i < buf.length; i++) {
      const ch = buf[i]!;
      if (HARD_ENDERS.includes(ch)) {
        let end = i + 1;
        while (end < buf.length && CLOSERS.includes(buf[end]!)) end++;
        return end;
      }
      if (ch === "\n") {
        let end = i + 1;
        while (end < buf.length && (buf[end] === "\n" || buf[end] === "\r")) end++;
        // A single newline is a fine paragraph boundary.
        if (buf.slice(0, i).trim().length > 0) return end;
      }
      if (ch === ".") {
        const prev = i > 0 ? buf[i - 1]! : "";
        if (/\d/.test(prev)) continue; // decimals / versions
        if (i + 1 >= buf.length) {
          if (!final) return 0; // wait to see what follows
          return i + 1;
        }
        const next = buf[i + 1]!;
        if (/\s/.test(next) || next === "\n") return i + 1;
        // Ellipsis
        if (next === "." && buf[i + 2] === ".") {
          let end = i + 3;
          while (end < buf.length && buf[end] === ".") end++;
          return end;
        }
      }
    }
    return 0;
  }

  private findSoftCut(): number {
    const limit = Math.min(this.maxLen, this.buffer.length);
    for (let i = limit - 1; i >= Math.max(this.minSplitLen, Math.floor(limit * 0.4)); i--) {
      if (SOFT_BREAKS.includes(this.buffer[i]!)) return i + 1;
    }
    // Hard cut, but never split a surrogate pair.
    let cut = limit;
    const code = this.buffer.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut--;
    return Math.max(1, cut);
  }
}
