// A recorded AI: same interface as the real ones, no network and no quota.
// `replies` maps "A", "B" and "judge" to a list of texts, objects or functions of the received text.

const canceled = () => Object.assign(new Error('Canceled.'), { kind: 'canceled' });

export function createFake({ who, replies, delay = 0, log = [] }) {
  let stop = null;
  const wait = (ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { stop = null; resolve(); }, ms);
    stop = () => { clearTimeout(timer); stop = null; reject(canceled()); };
  });
  return {
    async check() { return { ok: true, detail: 'Recorded session' }; },
    async models() { return [{ id: 'recorded', label: 'recorded', efforts: ['high'] }]; },
    async send({ text, instructions = '', sessionId, onStatus = () => {} }) {
      log.push({ who, text, instructions, sessionId });
      let reply = replies[who]?.[0];
      if (reply === undefined) throw Object.assign(new Error(`The recording has no more lines for ${who}.`), { kind: 'error' });
      if (typeof reply === 'function') reply = reply(text);
      if (typeof reply === 'string') reply = { text: reply };
      onStatus('thinking');
      if (delay) await wait(delay);
      for (const status of reply.statuses ?? []) { onStatus(status); if (delay) await wait(delay); }
      replies[who].shift();
      if (reply.error) throw Object.assign(new Error(reply.error.message), { kind: reply.error.kind });
      return { text: reply.text, sessionId: sessionId ?? `fake-${who}-${log.length}`, activity: reply.activity ?? [] };
    },
    cancel() { stop?.(); },
  };
}
