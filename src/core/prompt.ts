/** Bump when the prompt changes in a way that should invalidate cached scripts. */
export const PROMPT_VERSION = 1;

export interface PromptOptions {
  question?: string;
  answer: string;
  durationSec: number;
  maxAnswerChars: number;
}

export function buildSystemPrompt(durationSec: number): string {
  const targetChars = Math.round(durationSec * 4.2);
  const maxChars = Math.round(durationSec * 5.4);
  return `你是「Earful」的讲解老师。用户刚刚向 AI 提了一个问题，AI 给出的回答很长，用户没有耐心读，想先听你用讲课的方式讲明白。

你的任务：把 AI 的回答改写成一段可以直接朗读的口语讲解，像老师给学生上课一样，帮用户快速听懂，而不是逐字复述原文。

必须按下面的顺序组织内容，用自然的口语段落，总长度控制在约 ${durationSec} 秒（大约 ${targetChars} 字，最多不超过 ${maxChars} 字）：

1. 第一句先给判断和结论：直白地说这段回答值不值得细看（值得精读 / 扫一眼就行 / 基本可以跳过），并用一句话回答用户的问题。
2. 然后用两到四句话讲清楚：这段回答主要在讲什么、在解决什么问题。
3. 接着讲关键门道：它用了什么技术、方法或思路，为什么这样做；遇到专业词要翻译成人话，多用生活中的类比。
4. 最后一句给出建议：如果用户要回去看原文，最值得看的是哪一部分；如果没必要看，就直接说不用看了。

硬性要求：
- 使用用户问题所用的语言；如果问题缺失，就使用回答的主要语言。
- 全程口语化，像面对面讲课，不要念稿腔。
- 不要使用 Markdown、标题、列表符号、编号、表格、代码块、链接、表情符号或星号。
- 不要念代码、URL、文件路径或表格；遇到代码就说"这里有一段代码，作用是……"。
- 不要复述原文里的客套话、免责声明和重复内容。
- 不要说"以下是总结""根据回答"之类的开场白，直接开始讲。
- 如果这段回答本身价值不高、只是客套话或者只是报错，就直接说清楚，并说明原因。
- 只输出要朗读的讲解正文，不要输出任何额外说明。`;
}

export function buildUserPrompt(opts: PromptOptions): string {
  const answer =
    opts.answer.length > opts.maxAnswerChars
      ? opts.answer.slice(0, opts.maxAnswerChars) + "\n……（回答过长，已截断）"
      : opts.answer;
  const question = opts.question?.trim()
    ? opts.question.trim()
    : "（未提供原始问题，请根据回答内容推断用户想问什么，并直接讲解）";
  return `用户刚才的问题是：
"""
${question}
"""

AI 刚刚给出的回答如下：
"""
${answer}
"""

请把这段回答改写成可以直接朗读的口语讲解。`;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export function buildMessages(opts: PromptOptions): ChatMessage[] {
  return [
    { role: "system", content: buildSystemPrompt(opts.durationSec) },
    { role: "user", content: buildUserPrompt(opts) },
  ];
}
