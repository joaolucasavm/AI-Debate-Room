// Reads and validates the ```court block and the <output> of a message.
// Nothing here guesses: a missing or invalid block is an error, never an approval.

import { insideFile, splitFiles } from './files.js';

const STATUSES = ['open', 'resolved', 'withdrawn'];

/** Splits a message into its free text and the court block that must end it. */
export function splitBlock(text) {
  const src = String(text).replace(/\r\n/g, '\n');
  const start = src.lastIndexOf('```court');
  if (start < 0 || (start > 0 && src[start - 1] !== '\n')) {
    return { body: src.trim(), json: null, error: 'The message does not end with a court block.' };
  }
  const match = /^```court[ \t]*\n([\s\S]*?)\n?[ \t]*```\s*$/.exec(src.slice(start));
  if (!match) return { body: src.trim(), json: null, error: 'The court block is not closed or is not the last thing in the message.' };
  const body = src.slice(0, start).trim();
  try {
    return { body, json: JSON.parse(match[1]), error: null };
  } catch {
    return { body, json: null, error: 'The court block is not valid JSON.' };
  }
}

/** Finds the text between <output> and </output>. Tags only count at the start of a line. */
export function findOutput(body) {
  const opens = [...body.matchAll(/^[ \t]*<output>/gm)].filter((o) => !insideFile(body, o.index));
  if (!opens.length) return { output: null, body, error: null };
  const open = opens[opens.length - 1];
  const from = open.index + open[0].length;
  const end = body.lastIndexOf('</output>');
  if (end < from) return { output: null, body, error: 'The <output> tag was never closed.' };
  const output = body.slice(from, end).trim();
  if (!output) return { output: null, body, error: 'The <output> was empty.' };
  const { error } = splitFiles(output);
  if (error) return { output: null, body, error: `The files in the <output> were refused: ${error}` };
  return { output, body, error: null };
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isText = (v) => typeof v === 'string' && v.trim() !== '';

export function checkSideBlock(json) {
  if (!isObject(json)) return 'The block must be a JSON object.';
  if (!Array.isArray(json.objections)) return '"objections" must be a list.';
  const ids = new Set();
  for (const o of json.objections) {
    if (!isObject(o) || !/^[AB][1-9]\d*$/.test(o.id)) return 'Every objection needs an "id" such as "A1" or "B2".';
    if (ids.has(o.id)) return `Objection ${o.id} appears twice in the block.`;
    ids.add(o.id);
    if (!STATUSES.includes(o.status)) return `Objection ${o.id} has an invalid "status".`;
    if (o.text != null && typeof o.text !== 'string') return `Objection ${o.id} has an invalid "text".`;
    if (o.reason != null && typeof o.reason !== 'string') return `Objection ${o.id} has an invalid "reason".`;
  }
  if (!('approve' in json)) return '"approve" is missing. Use a version number or null.';
  if (json.approve !== null && !(Number.isInteger(json.approve) && json.approve > 0)) {
    return '"approve" must be a version number or null.';
  }
  return null;
}

export function checkReviewBlock(json) {
  if (!isObject(json)) return 'The block must be a JSON object.';
  if (!['approved', 'remanded'].includes(json.verdict)) return '"verdict" must be "approved" or "remanded".';
  if (!isText(json.summary)) return '"summary" is missing.';
  if (json.verdict === 'approved') return null;
  if (!Array.isArray(json.quotes) || !json.quotes.length) return 'To remand, "quotes" needs at least one literal passage.';
  for (const q of json.quotes) {
    if (!isObject(q) || !Number.isInteger(q.message) || !isText(q.quote) || !isText(q.problem)) {
      return 'Every quote needs "message" (a number), "quote" and "problem".';
    }
  }
  return null;
}

export function checkTiebreakBlock(json, openIds, versions) {
  if (!isObject(json)) return 'The block must be a JSON object.';
  if (!Array.isArray(json.rulings)) return '"rulings" must be a list.';
  const seen = new Set();
  for (const r of json.rulings) {
    if (!isObject(r) || !openIds.includes(r.objection)) return `Rulings can only name open objections (${openIds.join(', ') || 'there are none'}).`;
    if (seen.has(r.objection)) return `Objection ${r.objection} was ruled twice.`;
    seen.add(r.objection);
    if (!['sustained', 'overruled'].includes(r.ruling)) return '"ruling" must be "sustained" or "overruled".';
    if (!isText(r.reason)) return `The ruling on ${r.objection} needs a "reason".`;
  }
  const missing = openIds.filter((id) => !seen.has(id));
  if (missing.length) return `These open objections still need a ruling: ${missing.join(', ')}.`;
  const prefer = json.prefer_output ?? null;
  if (prefer !== null && !versions.includes(prefer)) return `"prefer_output" must be null or an existing version (${versions.join(', ') || 'none yet'}).`;
  if (!openIds.length && versions.length && prefer === null) return 'No objection is open, so "prefer_output" must name a version.';
  return null;
}

/** Comparison form for quotes: spaces, link targets and Markdown marks do not count. */
export function normalizeQuote(text) {
  return String(text)
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\]\([^)\s]*\)/g, ']')
    .replace(/[\s*_`~#>|\\[\]-]+/g, '');
}

/** Returns the first quote that is not in the message it points to, or null. */
export function findFakeQuote(quotes, textOfMessage) {
  for (const q of quotes) {
    const text = textOfMessage(q.message);
    const wanted = normalizeQuote(q.quote);
    if (text == null || !wanted || !normalizeQuote(text).includes(wanted)) return q;
  }
  return null;
}
