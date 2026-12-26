// Creates the files of an approved result in sessions/<id>/result/. The AIs never write to the disk.

import { mkdirSync, writeFileSync, existsSync, readdirSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';
import { filesOf, isPdf } from '../engine/files.js';
import { createMarkdown } from '../ui/markdown.js';

// Raw HTML is already shown as text. What is left to remove here is any link that is not a web address.
const webLinksOnly = { sanitize: (html) => html.replace(/ href="(?!https?:\/\/)[^"]*"/gi, '') };
const toHtml = createMarkdown({ marked, purify: webLinksOnly });

const STYLE = `body{font:11pt/1.5 "Segoe UI",sans-serif;color:#1c1c1c;margin:0;overflow-wrap:anywhere}
h1{font-size:20pt;line-height:1.2}h2{font-size:15pt}h3{font-size:12.5pt}h1,h2,h3,h4{break-after:avoid;margin:1.2em 0 .4em}h1:first-child{margin-top:0}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:4pt 7pt;text-align:left}tr{break-inside:avoid}
code{font:9.5pt Consolas,monospace;background:#f2f2f2;padding:0 2pt}pre{background:#f2f2f2;padding:8pt;white-space:pre-wrap}pre code{padding:0}
blockquote{border-left:3pt solid #bbb;margin-left:0;padding-left:10pt}a{color:#1a4fa3}`;

/** The page that becomes a PDF. It cannot run scripts or load anything. */
export const pdfPage = (markdown) => `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>${STYLE}</style></head><body>${toHtml(markdown)}</body></html>`;

/** Writes what is missing and never replaces a file, because the user may have edited it. */
export async function deliver(folder, output, { toPdf }) {
  const made = [];
  for (const { name, content } of filesOf(output)) {
    const file = path.join(folder, ...name.split('/'));
    let error = null;
    try {
      if (!existsSync(file)) {
        const data = isPdf(name) ? await toPdf(pdfPage(content)) : content;
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, data, { flag: 'wx' });
      }
    } catch (e) { error = e.message; }
    made.push({ name, path: file, error });
  }
  return made;
}

/** Copies the whole result into a new folder inside `target`, so nothing there is replaced. */
export function copyAll(folder, target, id) {
  const base = path.join(target, `debate-${id.slice(0, 19)}`);
  let to = base;
  for (let i = 2; existsSync(to); i++) to = `${base} (${i})`;
  // Not cpSync: on Windows, Node 24 crashes with it when the path has an accent.
  mkdirSync(to, { recursive: true });
  for (const item of readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue;
    const from = path.join(item.parentPath, item.name);
    const copy = path.join(to, path.relative(folder, from));
    mkdirSync(path.dirname(copy), { recursive: true });
    copyFileSync(from, copy);
  }
  return to;
}

export const copyOne = (from, to) => { if (path.resolve(from) !== path.resolve(to)) copyFileSync(from, to); };
