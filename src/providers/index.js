import { createClaude } from './claude.js';
import { createCodex } from './codex.js';
import { createGemini } from './gemini.js';

export const PROVIDERS = {
  claude: { create: createClaude, name: 'Claude', cli: 'Claude Code' },
  codex: { create: createCodex, name: 'GPT', cli: 'Codex' },
  gemini: { create: createGemini, name: 'Gemini', cli: 'Antigravity' },
};
