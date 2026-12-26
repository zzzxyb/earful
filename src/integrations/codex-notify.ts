/**
 * Safe, minimal editing of the top-level `notify = [...]` key in Codex's config.toml.
 * We only touch that one assignment and leave the rest of the file byte-for-byte intact.
 */

interface NotifyLocation {
  start: number;
  end: number;
  raw: string;
  valueText: string;
}

function bracketBalance(text: string): number {
  let balance = 0;
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quote === '"') {
      if (ch === "\\") i++;
      else if (ch === '"') quote = null;
      continue;
    }
    if (quote === "'") {
      if (ch === "'") quote = null;
      continue;
    }
    if (ch === "#") {
      while (i < text.length && text[i] !== "\n") i++;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "[") balance++;
    else if (ch === "]") balance--;
  }
  return balance;
}

export function findTopLevelNotify(toml: string): NotifyLocation | null {
  const lines = toml.split("\n");
  let offset = 0;
  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i]!;
    const line = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine;
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) break; // reached the first table: no more top-level keys
    const m = line.match(/^\s*notify\s*=/);
    if (m) {
      let endLine = i;
      let valueText = line.slice(line.indexOf("=") + 1);
      let balance = bracketBalance(valueText);
      while (balance > 0 && endLine + 1 < lines.length) {
        endLine++;
        const next = lines[endLine]!.replace(/\r$/, "");
        valueText += "\n" + next;
        balance += bracketBalance(next);
      }
      let end = 0;
      for (let k = 0; k <= endLine; k++) end += lines[k]!.length + (k < endLine ? 1 : 0);
      return { start: offset, end, raw: toml.slice(offset, end), valueText };
    }
    offset += rawLine.length + 1;
  }
  return null;
}

/** Parse a TOML array of strings (the subset Codex configs use for `notify`). */
export function parseTomlStringArray(valueText: string): string[] {
  let i = 0;
  let s = valueText;
  // Skip to the opening bracket, ignoring whitespace and comments.
  const skipTrivia = () => {
    while (i < s.length) {
      const ch = s[i]!;
      if (/\s/.test(ch)) {
        i++;
      } else if (ch === "#") {
        while (i < s.length && s[i] !== "\n") i++;
      } else break;
    }
  };
  skipTrivia();
  if (s[i] !== "[") throw new Error("notify 不是数组");
  i++;
  const out: string[] = [];
  while (true) {
    skipTrivia();
    if (i >= s.length) throw new Error("notify 数组没有结束");
    const ch = s[i]!;
    if (ch === "]") {
      i++;
      return out;
    }
    if (ch === ",") {
      i++;
      continue;
    }
    if (ch === '"') {
      i++;
      let raw = '"';
      let closed = false;
      while (i < s.length) {
        const c = s[i]!;
        raw += c;
        i++;
        if (c === "\\") {
          if (i < s.length) {
            raw += s[i]!;
            i++;
          }
        } else if (c === '"') {
          closed = true;
          break;
        }
      }
      if (!closed) throw new Error("notify 字符串没有结束");
      try {
        out.push(JSON.parse(raw) as string);
      } catch {
        throw new Error("notify 字符串包含无法解析的转义");
      }
    } else if (ch === "'") {
      i++;
      let value = "";
      let closed = false;
      while (i < s.length) {
        const c = s[i]!;
        i++;
        if (c === "'") {
          closed = true;
          break;
        }
        value += c;
      }
      if (!closed) throw new Error("notify 字符串没有结束");
      out.push(value);
    } else {
      throw new Error(`notify 数组包含不支持的内容：${ch}`);
    }
  }
}

export function formatNotifyAssignment(command: string[]): string {
  return `notify = ${JSON.stringify(command)}`;
}

export function isOurCodexCommand(value: unknown): boolean {
  if (!Array.isArray(value)) return false;
  for (let i = 0; i < value.length - 1; i++) {
    if (value[i] === "hook" && value[i + 1] === "codex") return true;
  }
  return false;
}

export function readCodexNotify(toml: string): string[] | null {
  const loc = findTopLevelNotify(toml);
  if (!loc) return null;
  return parseTomlStringArray(loc.valueText);
}

export interface SetNotifyResult {
  toml: string;
  previousValue: string[] | null;
  changed: boolean;
}

export function setCodexNotify(toml: string, command: string[]): SetNotifyResult {
  const assignment = formatNotifyAssignment(command);
  const loc = findTopLevelNotify(toml);
  if (loc) {
    const previousValue = parseTomlStringArray(loc.valueText);
    const next = toml.slice(0, loc.start) + assignment + toml.slice(loc.end);
    return { toml: next, previousValue, changed: next !== toml };
  }
  const next = assignment + "\n" + toml;
  return { toml: next, previousValue: null, changed: true };
}

export interface RestoreNotifyResult {
  toml: string;
  changed: boolean;
}

/** Restore the previous notify array (or remove ours) if the current notify is still ours. */
export function restoreCodexNotify(toml: string, previousNotify: string[] | null): RestoreNotifyResult {
  const loc = findTopLevelNotify(toml);
  if (!loc) return { toml, changed: false };
  const current = parseTomlStringArray(loc.valueText);
  if (!isOurCodexCommand(current)) return { toml, changed: false };

  if (previousNotify && previousNotify.length > 0) {
    const assignment = formatNotifyAssignment(previousNotify);
    return { toml: toml.slice(0, loc.start) + assignment + toml.slice(loc.end), changed: true };
  }
  let next = toml.slice(0, loc.start) + toml.slice(loc.end);
  // Drop a leading blank line left behind when notify was the first line.
  if (loc.start === 0 && next.startsWith("\n")) next = next.slice(1);
  return { toml: next, changed: true };
}
