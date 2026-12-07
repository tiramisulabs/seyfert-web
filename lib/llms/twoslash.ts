// Twoslash code blocks carry compiler directives, hidden setup and type
// queries that only make sense to the twoslash renderer. Plain-Markdown
// readers (llms.txt, `.md` pages) should get the code a reader would see.

const CUT_BEFORE = /^\s*\/\/\s*---cut(?:-before)?---\s*$/;
const CUT_AFTER = /^\s*\/\/\s*---cut-after---\s*$/;
const CUT_START = /^\s*\/\/\s*---cut-start---\s*$/;
const CUT_END = /^\s*\/\/\s*---cut-end---\s*$/;
const FILENAME = /^\s*\/\/\s*@filename:\s*(.+?)\s*$/;
const DIRECTIVE = /^\s*\/\/\s*@[\w-]+/;
const QUERY = /^\s*\/\/\s*\^[?|~!^]*/;

export function stripTwoslash(code: string): string {
  let lines = code.split('\n');

  const lastCut = lines.findLastIndex((line) => CUT_BEFORE.test(line));
  if (lastCut !== -1) lines = lines.slice(lastCut + 1);

  const cutAfter = lines.findIndex((line) => CUT_AFTER.test(line));
  if (cutAfter !== -1) lines = lines.slice(0, cutAfter);

  const visible: string[] = [];
  let hidden = false;

  for (const line of lines) {
    if (CUT_START.test(line)) {
      hidden = true;
      continue;
    }
    if (CUT_END.test(line)) {
      hidden = false;
      continue;
    }
    if (hidden || QUERY.test(line)) continue;

    const filename = FILENAME.exec(line);
    if (filename) {
      visible.push(`// ${filename[1]}`);
      continue;
    }
    if (DIRECTIVE.test(line)) continue;

    visible.push(line);
  }

  while (visible.length > 0 && visible[0].trim() === '') visible.shift();
  while (visible.length > 0 && visible.at(-1)!.trim() === '') visible.pop();

  return visible.join('\n');
}

export function isTwoslashMeta(meta: string | null | undefined): boolean {
  return meta != null && /(^|\s)twoslash(\s|$)/.test(meta);
}

export function toPlainCodeFence(lang: string | null | undefined, meta: string | null | undefined, code: string): string {
  const body = stripTwoslash(code);
  const info = [lang, meta?.replace(/(^|\s)twoslash(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim()]
    .filter(Boolean)
    .join(' ');
  const longestRun = Math.max(0, ...[...body.matchAll(/`+/g)].map((match) => match[0].length));
  const fence = '`'.repeat(Math.max(3, longestRun + 1));

  return `${fence}${info}\n${body}\n${fence}`;
}
