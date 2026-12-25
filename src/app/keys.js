// API keys, encrypted by Windows through safeStorage. They never go back to the screen.

import { safeStorage } from 'electron';
import { readFileSync, writeFileSync } from 'node:fs';

export function createKeys(file) {
  const load = () => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return {}; } };
  const store = (all) => writeFileSync(file, JSON.stringify(all), 'utf8');
  return {
    has: (ai) => Boolean(load()[ai]),
    get(ai) {
      const saved = load()[ai];
      if (!saved) return null;
      try { return safeStorage.decryptString(Buffer.from(saved, 'base64')); } catch { return null; }
    },
    set(ai, key) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows could not encrypt the key, so it was not saved.');
      store({ ...load(), [ai]: safeStorage.encryptString(key).toString('base64') });
    },
    clear(ai) { const all = load(); delete all[ai]; store(all); },
  };
}
