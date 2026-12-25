// AI text is untrusted. HTML is shown as text, images become plain text, and DOMPurify checks the result.

const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const ALLOWED = ['p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'em', 'del', 'code', 'pre', 'blockquote',
  'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'a'];

export function createMarkdown({ marked, purify }) {
  const renderer = new marked.Renderer();
  renderer.html = ({ text }) => escape(text);
  renderer.image = ({ text, href }) => escape(`[image: ${text || 'untitled'} (${href})]`);
  renderer.checkbox = ({ checked }) => (checked ? '[x] ' : '[ ] ');
  return (text) => purify.sanitize(marked.parse(String(text), { renderer, gfm: true, breaks: true, async: false }), {
    ALLOWED_TAGS: ALLOWED,
    ALLOWED_ATTR: ['href', 'start', 'align'],
    ALLOWED_URI_REGEXP: /^https?:\/\//i,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}
