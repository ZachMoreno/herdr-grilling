// Reads a /grilling round out of an agent's message, and writes the two texts made
// from one: what the voice says, and the reply that goes back to the agent.
// Pure functions: `node test.mjs` runs them without Herdr.

const QUESTION = /^[\s>#*-]*❓/;
const RECOMMEND = /^\s*(?:[-*>]\s*)?(?:\*\*)?➡️?\s*/u;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
// "- **(a)** text", "(a) text", "a) text", "- **Option A:** text", "- **A.** text"
const OPTION = /^(\s*)(?:[-*+]\s+)?(?:\*\*)?(?:option\s+)?(?:\(([a-h])\)|([a-h])[).:])(?:\*\*)?[.:)]?\s+(.*)$/i;

const trimBlank = (lines) => {
  let a = 0, b = lines.length;
  while (a < b && (!lines[a].trim() || RULE.test(lines[a]))) a++;
  while (b > a && (!lines[b - 1].trim() || RULE.test(lines[b - 1]))) b--;
  return lines.slice(a, b);
};
const join = (lines) => trimBlank(lines).join("\n");

// "❓ **Q1** - **Title**: body", "❓ **Q1 - Title?** body", "❓ **Q1: Title** body"
function heading(line) {
  let s = line.replace(QUESTION, "").trim();
  let number = null;
  const n = /^(?:\*\*)?\s*Q\s*(\d+)\s*(\*\*)?\s*[-–—:.)]*\s*/i.exec(s);
  if (n) {
    number = Number(n[1]);
    const stillBold = s.startsWith("**") && !n[2];
    s = (stillBold ? "**" : "") + s.slice(n[0].length);
  }
  const bold = /^\*\*(.+?)\*\*\s*[:.–—-]?\s*(.*)$/.exec(s);
  if (bold) return { number, title: bold[1].replace(/[:\s]+$/, ""), rest: bold[2] };
  const colon = /^([^:]{3,90}):\s+(.*)$/.exec(s);
  if (colon) return { number, title: colon[1], rest: colon[2] };
  return { number, title: s, rest: "" };
}

function splitOptions(lines) {
  const before = [], options = [], after = [];
  let current = null, fenced = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const m = fenced ? null : OPTION.exec(line);
    const id = m && (m[2] ?? m[3]).toLowerCase();
    // Letters must run a, b, c: a stray "e.g." or "(c) 2026" is prose.
    if (m && id === String.fromCharCode(97 + options.length)) {
      current = { id, indent: m[1].length, lines: [m[4]] };
      options.push(current);
    } else if (!current) before.push(line);
    else if (after.length) after.push(line);
    else if (line.trim() && /^\S/.test(line) && !/^[-*+]\s/.test(line) && current.lines.at(-1) === "") after.push(line);
    else current.lines.push(line.trim() ? line.slice(Math.min(current.indent + 2, line.length - line.trimStart().length)) : "");
  }
  if (options.length < 2) return inlineOptions(join(lines));
  return { body: join(before), options: options.map((o) => ({ id: o.id, text: join(o.lines) })), after: join(after) };
}

// "Pick one: (a) this; (b) that; (c) neither." on one line.
function inlineOptions(text) {
  const none = { body: text, options: [], after: "" };
  const line = text.split("\n").find((l) => /\(a\)\s.*\(b\)\s/.test(l));
  if (!line) return none;
  const parts = line.split(/(?:\*\*)?\(([a-h])\)(?:\*\*)?\s+/), options = [];
  for (let i = 1; i < parts.length; i += 2) {
    if (parts[i] !== String.fromCharCode(97 + options.length)) return none;
    options.push({ id: parts[i], text: parts[i + 1].trim().replace(/[;,]$/, "") });
  }
  return { body: text.replace(line, parts[0].trim()).trim(), options, after: "" };
}

// The option a recommendation opens with: "(b). …", "**(a)**, as …", "Option C".
export function recommended(text, options) {
  text = text.trim().replace(/^I(?:'d| would)? recommend:?\s+/i, "");
  const m = /^(?:\*\*)?(?:option\s+)?(?:\(([a-h])\)|([a-h])(?=[\s).,:*]|$))/i.exec(text);
  const id = m && (m[1] ?? m[2]).toLowerCase();
  // "A plain list" starts with an article, not with option A.
  if (!m || (!m[1] && /^a\s+[a-z]/i.test(text) && !/^(?:\*\*)?option/i.test(text))) return null;
  return options.some((o) => o.id === id) ? id : null;
}

export function parseRound(message) {
  const lines = (message ?? "").replace(/\r/g, "").split("\n");
  const starts = [];
  let fenced = false;
  lines.forEach((l, i) => { if (/^\s*```/.test(l)) fenced = !fenced; else if (!fenced && QUESTION.test(l)) starts.push(i); });
  if (!starts.length) return null;
  let outro = "";
  const questions = starts.map((start, i) => {
    let block = lines.slice(start, starts[i + 1] ?? lines.length);
    const { number, title, rest } = heading(block[0]);
    block = [rest, ...block.slice(1)];
    const at = block.findIndex((l) => RECOMMEND.test(l));
    let body = at < 0 ? block : block.slice(0, at), rec = at < 0 ? [] : block.slice(at);
    if (rec.length) rec = [rec[0].replace(RECOMMEND, ""), ...rec.slice(1)];
    // What follows the last question's closing rule is the agent talking to you again.
    const tail = i === starts.length - 1 ? (rec.length ? rec : body) : null;
    const rule = tail ? tail.findIndex((l, j) => j > 0 && RULE.test(l)) : -1;
    if (rule > 0) { outro = join(tail.slice(rule + 1)); tail.length = rule; }
    const split = splitOptions(body), recommendation = join(rec);
    return {
      key: String(number ?? i + 1), title: title || `Question ${number ?? i + 1}`,
      body: split.body, options: split.options, after: split.after,
      recommendation: recommendation || null, pick: recommended(recommendation, split.options),
    };
  });
  return { intro: join(lines.slice(0, starts[0])), outro, questions };
}

// ---- what the voice says ----

// Markdown to words. The voice ends a sentence at every full stop, so the dots inside
// "0.14" and "globals.css" become words; list items and lines get a stop of their own.
export function speakable(markdown) {
  return (markdown ?? "")
    .replace(/```[\s\S]*?(?:```|$)/g, "\nCode is on screen.\n")
    .replace(/(?:^[ \t]*\|.*\|[ \t]*(?:\n|$))+/gm, "\nA table is on screen.\n")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "a link")
    .replace(/`([^`]*)`/g, (_m, code) => code.replace(/[_/]+/g, " ").replace(/^[@.\s]+/, "").replace(/([a-z])([A-Z])/g, "$1 $2"))
    .replace(/\*\*|__|~~/g, "").replace(/(^|\s)[*_](\S[^*_\n]*)[*_]/g, "$1$2")
    .replace(/^\s*#{1,6}\s*/gm, "").replace(/^\s*>\s?/gm, "").replace(/^\s*[-*+]\s+/gm, "").replace(/^\s*[-*_]{3,}\s*$/gm, "")
    .replace(/\be\.g\./gi, "for example").replace(/\bi\.e\./gi, "that is").replace(/\betc\./gi, "and so on").replace(/\bvs\.?\s/gi, "versus ")
    .replace(/\(([a-h])\)/gi, (_m, l) => `option ${l.toUpperCase()}`)
    .replace(/(\d)\.(?=\d)/g, "$1 point ").replace(/([\p{L}\d])\.(?=[\p{L}\d])/gu, "$1 dot ")
    .replace(/\s*(?:→|->|=>)\s*/g, " to ").replace(/\s+[–—]\s+/g, ", ").replace(/~(?=\d)/g, "about ").replace(/±/g, "plus or minus ")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .split("\n").map((l) => l.trim()).filter(Boolean).map((l) => (/[.!?:;,]$/.test(l) ? l : `${l}.`)).join(" ")
    .replace(/:(?=\s|$)/g, ".").replace(/\s+/g, " ").trim();
}

export function script(round, index) {
  const q = round.questions[index];
  if (!q) return "";
  const title = speakable(q.title);
  const parts = [`Question ${index + 1} of ${round.questions.length}. ${title}`, speakable(q.body)];
  for (const o of q.options) parts.push(`Option ${o.id.length === 1 ? o.id.toUpperCase() : ""}. ${speakable(o.text)}`.replace("Option . ", "Option. "));
  if (q.after) parts.push(speakable(q.after));
  if (q.recommendation) parts.push(`I recommend. ${speakable(q.recommendation)}`);
  return parts.filter(Boolean).join(" ");
}

// ---- the reply ----

// answers: { [key]: { agree?, option?, note? } }
export const answered = (a) => !!(a && (a.agree || a.option || a.note?.trim()));

export function reply(round, answers) {
  const out = [], open = [];
  for (const q of round.questions) {
    const a = answers[q.key];
    if (!answered(a)) { open.push(`Q${q.key}`); continue; }
    const note = a.note?.trim();
    const choice = a.agree ? "Agreed, go with your recommendation." : a.option ? `Option (${a.option}).` : "";
    out.push(`Q${q.key} (${q.title.replace(/[`*]/g, "")}): ${[choice, note].filter(Boolean).join(" ")}`);
  }
  if (open.length) out.push(`Not answered yet: ${open.join(", ")}.`);
  return out.join("\n");
}
