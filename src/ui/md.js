import { marked } from '../../node_modules/marked/lib/marked.esm.js';
import DOMPurify from '../../node_modules/dompurify/dist/purify.es.mjs';
import { createMarkdown } from './markdown.js';

export const md = createMarkdown({ marked, purify: DOMPurify });
