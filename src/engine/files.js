// Files inside an <output>. The AIs only write text: the app is the one that creates the files, after both sides approve.
// A tag counts only on its own line, with no space before it.

const OPEN = /^<file name="([^"\n]*)">[ \t]*$/;
const CLOSE = /^<\/file>[ \t]*$/;
const MAX_FILES = 50;
const MAX_NAME = 120;

// Text cannot become one of these, so the file would be broken.
const BINARY = /\.(docx?|dotx?|xlsx?|xlsm|pptx?|od[tsp]|rtf|epub|zip|rar|7z|gz|tar|png|jpe?g|gif|webp|bmp|ico|tiff?|heic|mp[34]|wav|ogg|webm|mov|avi|exe|dll|msi|com|scr|jar|apk|ttf|otf|woff2?|db|sqlite3?)$/i;
// Windows acts on these just by showing their folder.
const SHELL = /(^|\/)desktop\.ini$|\.(lnk|url|scf|pif|library-ms|searchconnector-ms|search-ms|website)$/i;
const RESERVED = /^(con|prn|aux|nul|conin\$|conout\$|clock\$|com[0-9¹²³]|lpt[0-9¹²³])[ ]*(\.|$)/i;

export const isPdf = (name) => /\.pdf$/i.test(name);

/** Why this name cannot be used, or null. */
export function nameProblem(name) {
  if (!name) return 'a file has no name.';
  const shown = `"${name.slice(0, 80)}"`;
  if (name.length > MAX_NAME) return `the name ${shown} is too long. The limit is ${MAX_NAME} characters.`;
  if (/[<>:"|?*\\]|\p{C}/u.test(name)) return `the name ${shown} has a character that is not allowed. Use / between folders.`;
  for (const part of name.split('/')) {
    if (!part || /^\.+$/.test(part) || /^ |[ .]$/.test(part) || RESERVED.test(part)) return `the name ${shown} is not a valid relative path on Windows.`;
  }
  if (BINARY.test(name)) return `${shown} is not a text format, so the app cannot create it. Use a text format or .pdf.`;
  if (SHELL.test(name)) return `the app does not create files such as ${shown}.`;
  return null;
}

function setProblem(files) {
  if (files.length > MAX_FILES) return `there are ${files.length} files. The limit is ${MAX_FILES}.`;
  const names = files.map((f) => f.name.normalize('NFC').toLowerCase());
  for (const [i, name] of names.entries()) {
    if (names.indexOf(name) !== i) return `"${files[i].name}" appears twice.`;
    if (names.some((other) => other.startsWith(`${name}/`))) return `"${files[i].name}" is both a file and a folder.`;
  }
  for (const f of files) {
    if (!f.content.trim()) return `"${f.name}" is empty.`;
    const fence = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*\n\1[ \t]*$/.exec(f.content.trim());
    if (fence && !f.content.trim().slice(fence[1].length).split('\n').slice(1, -1).some((l) => l.startsWith(fence[1]))) {
      return `the content of "${f.name}" is wrapped in a Markdown code fence, which would end up inside the file. Remove the fence.`;
    }
  }
  return null;
}

/**
 * Splits an output into parts, in order: { text } or { name, content }.
 * A file ends at the last closing tag before the next file, so its content may mention the tag.
 */
export function splitFiles(output) {
  const lines = String(output).split('\n');
  const starts = lines.flatMap((l, i) => (OPEN.test(l) ? [i] : []));
  const parts = [];
  let error = null;
  const prose = (from, to) => {
    const text = lines.slice(from, to).join('\n').trim();
    if (/^[ \t]*<\/?file\b/m.test(text)) error ??= 'a <file> tag could not be read. Write <file name="..."> and </file> each on its own line, with nothing before them.';
    if (text) parts.push({ text });
  };
  prose(0, starts[0] ?? lines.length);
  for (const [k, start] of starts.entries()) {
    const next = starts[k + 1] ?? lines.length;
    const name = OPEN.exec(lines[start])[1];
    let end = next - 1;
    while (end > start && !CLOSE.test(lines[end])) end--;
    if (end === start) {
      error ??= `the file "${name.slice(0, 80)}" was never closed with </file>.`;
      prose(start + 1, next);
      continue;
    }
    error ??= nameProblem(name);
    parts.push({ name, content: `${lines.slice(start + 1, end).join('\n')}\n` });
    prose(end + 1, next);
  }
  return { parts, error: error ?? setProblem(parts.filter((p) => p.name !== undefined)) };
}

/** The files of an approved output. An output the app could not read has none. */
export function filesOf(output) {
  const { parts, error } = splitFiles(output);
  return error ? [] : parts.filter((p) => p.name !== undefined);
}

/** True when this position is inside a file, where <output> may be just part of an HTML page. */
export function insideFile(text, index) {
  let inside = false;
  for (const line of text.slice(0, index).split('\n')) {
    if (OPEN.test(line)) inside = true;
    else if (CLOSE.test(line)) inside = false;
  }
  return inside;
}

/** The output as Markdown for people: each file, complete, in a code block under its name. */
export function readableOutput(output) {
  const { parts, error } = splitFiles(output);
  if (error || !parts.some((p) => p.name !== undefined)) return output;
  return parts.map((p) => {
    if (p.name === undefined) return p.text;
    const longest = Math.max(2, ...(p.content.match(/`+/g) ?? []).map((run) => run.length));
    const fence = '`'.repeat(longest + 1);
    return `**\`${p.name.replace(/`/g, "'")}\`**\n\n${fence}\n${p.content}${fence}`;
  }).join('\n\n');
}
