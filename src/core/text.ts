import { sha1 } from "./config.ts";

// CSI, OSC and other ANSI escape sequences.
const ANSI_RE =
  // eslint-disable-next-line no-control-regex
  /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

export function stripAnsi(input: string): string {
  return input.replace(ANSI_RE, "");
}

export function normalizeForHash(input: string): string {
  return stripAnsi(input).replace(/\s+/g, " ").trim();
}

export function answerHash(answer: string): string {
  return sha1(normalizeForHash(answer));
}

export function collapseWhitespace(input: string): string {
  return input.replace(/[ \t\f\v]+/g, " ").replace(/\s*\n\s*/g, " ").trim();
}

/**
 * Convert markdown-ish or terminal-ish text into something that is pleasant to read aloud.
 * This is intentionally conservative: it never removes words the listener needs.
 */
export function toSpeakable(raw: string): string {
  let s = stripAnsi(raw);

  // Fenced code that somehow slipped into a spoken chunk.
  s = s.replace(/```[\s\S]*?```/g, " 这里有一段代码。 ");

  // Images, links, autolinks, bare URLs.
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, " ");
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  s = s.replace(/<(?:https?|mailto):[^>]+>/g, " ");
  s = s.replace(/https?:\/\/[^\s)）"']+/g, " ");
  s = s.replace(/\bwww\.[^\s)）"']+/g, " ");

  // Inline code keeps its content.
  s = s.replace(/`([^`]+)`/g, "$1");

  // Tables: drop separator rows, turn cell borders into pauses.
  s = s
    .split("\n")
    .filter((line) => !/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line))
    .map((line) => (line.includes("|") ? line.replace(/\|/g, "，") : line))
    .join("\n");

  // Headings, quotes, list markers.
  s = s.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  s = s.replace(/^\s{0,3}>\s?/gm, "");
  s = s.replace(/^\s{0,3}[-*+]\s+/gm, "");
  s = s.replace(/^\s{0,3}\d{1,3}[.)]\s+/gm, "");

  // Emphasis markers.
  s = s.replace(/\*\*|__|~~/g, "");
  s = s.replace(/(^|\s)_([^_\n]+)_(?=\s|[，。,.!?！？]|$)/g, "$1$2");
  s = s.replace(/\*/g, "");

  // HTML tags and common entities.
  s = s.replace(/<[^>]+>/g, " ");
  s = s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "和")
    .replace(/&lt;/g, "小于")
    .replace(/&gt;/g, "大于")
    .replace(/&quot;/g, "")
    .replace(/&#39;/g, "");

  // Citations and inline reference markers such as [1] or [12].
  s = s.replace(/\[\d{1,3}(?:[,，\-–]\s*\d{1,3})*\]/g, "");

  // Bracket labels: 【一句话结论】 -> 一句话结论，
  s = s.replace(/【([^】\n]{1,24})】/g, "$1，");
  s = s.replace(/[【】]/g, "");

  // Symbols that TTS engines read badly.
  s = s.replace(/→|->|=>/g, " 到 ");
  s = s.replace(/[•·▪◦●○■□◆◇]/g, " ");
  s = s.replace(/\p{Extended_Pictographic}/gu, "");
  s = s.replace(/[\u200d\ufe0f]/g, "");

  // XML/SSML hazards.
  s = s.replace(/[<>&]/g, " ");

  // Collapse newlines into sentence-ish pauses.
  s = s
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("。");

  s = s.replace(/[ \t\f\v]+/g, " ");
  s = s.replace(/\s*([，。！？；：、,.!?;:])\s*/g, "$1");
  s = s.replace(/([，。！？；：、,.!?;:])\1+/g, "$1");
  s = s.replace(/^[，。；：、,.;:\s]+/, "").trim();

  return s;
}

/** Remove fenced code blocks, keeping a short placeholder sentence. */
export function stripCodeBlocks(input: string): string {
  return input.replace(/```[\s\S]*?```/g, " 这里有一段代码，具体内容我先跳过。 ");
}

export function splitSentences(input: string): string[] {
  const out: string[] = [];
  let current = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    current += ch;
    if ("。！？!?；;".includes(ch)) {
      while (i + 1 < input.length && "”’」』）)\"'".includes(input[i + 1]!)) {
        current += input[++i];
      }
      if (current.trim()) out.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) out.push(current.trim());
  return out;
}

/**
 * No-LLM fallback: a readable "read the key points" script built from the raw answer.
 */
export function extractiveScript(question: string | undefined, answer: string, maxChars = 480): string {
  const body = toSpeakable(stripCodeBlocks(stripAnsi(answer)));
  const sentences = splitSentences(body);
  const picked: string[] = [];
  let total = 0;
  for (const sentence of sentences) {
    if (picked.length >= 2 && total + sentence.length > maxChars) break;
    picked.push(sentence);
    total += sentence.length;
  }
  let text = picked.join("");
  if (body.length > total + 20) text += "。后面的细节我就不逐字念了，需要的话可以回去看原文。";

  const q = question ? `你刚才问的是：${collapseWhitespace(toSpeakable(question))}。` : "";
  return (
    `先说明一下，现在还没有配置大模型，我先直接帮你把这段回答的要点念一遍。` +
    q +
    text
  );
}
