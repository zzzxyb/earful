import { sha1 } from "../core/config.ts";
import { readClipboard as defaultReadClipboard } from "../core/clipboard.ts";
import { errorMessage, logLine } from "../core/log.ts";

export interface ClipboardWatcherOptions {
  pollMs: number;
  minChars: number;
  /** Called when the clipboard changes to text of at least minChars (and was not just spoken). */
  onText: (text: string) => void | Promise<void>;
  readClipboard?: () => string | null;
  log?: (message: string) => void;
}

/**
 * Polls the system clipboard and calls onText whenever its content changes to a
 * reasonably long piece of text. Whatever is on the clipboard when the watcher
 * starts is treated as a baseline and never spoken.
 */
export class ClipboardWatcher {
  private readonly read: () => string | null;
  private readonly log: (message: string) => void;
  private readonly minChars: number;
  private readonly pollMs: number;
  private lastSeen = "";
  private lastSpokenHash = "";
  private timer: ReturnType<typeof setInterval> | null = null;
  private polling = false;

  constructor(private readonly opts: ClipboardWatcherOptions) {
    this.read = opts.readClipboard ?? defaultReadClipboard;
    this.log = opts.log ?? logLine;
    this.minChars = Math.max(1, opts.minChars);
    this.pollMs = Math.max(100, opts.pollMs);
  }

  start(): void {
    if (this.timer) return;
    try {
      this.lastSeen = this.read() ?? "";
    } catch {
      this.lastSeen = "";
    }
    this.timer = setInterval(() => this.poll(), this.pollMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Exposed for tests: run one poll cycle synchronously. */
  poll(): void {
    if (this.polling) return;
    this.polling = true;
    try {
      const current = this.read();
      if (current === null || current === undefined) return;
      if (current === this.lastSeen) return;
      this.lastSeen = current;
      const text = current.trim();
      if (text.length < this.minChars) return;
      const hash = sha1(text);
      if (hash === this.lastSpokenHash) return;
      this.lastSpokenHash = hash;
      try {
        const result = this.opts.onText(current);
        if (result && typeof (result as Promise<void>).catch === "function") {
          (result as Promise<void>).catch((err) => this.log(`clipboard onText failed: ${errorMessage(err)}`));
        }
      } catch (err) {
        this.log(`clipboard onText failed: ${errorMessage(err)}`);
      }
    } catch (err) {
      this.log(`clipboard poll failed: ${errorMessage(err)}`);
    } finally {
      this.polling = false;
    }
  }
}
