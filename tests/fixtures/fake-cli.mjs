// Stands in for claude, codex and agy in the tests. It records how it was called and prints a recorded answer.
import { appendFileSync, readFileSync } from 'node:fs';

const [name, ...args] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(process.env.FAKE_CLI_PLAN, 'utf8'));
let stdin = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) stdin += chunk;
appendFileSync(process.env.FAKE_CLI_LOG, `${JSON.stringify({ at: Date.now(), name, args, stdin, cwd: process.cwd(), env: process.env })}\n`);
const answer = plan.find((p) => p.name === name && p.when.every((w) => args.includes(w))) ?? { stdout: '', code: 0 };
if (answer.delay) await new Promise((done) => setTimeout(done, answer.delay));
if (answer.hang) setInterval(() => {}, 1000);
else {
  process.stderr.write(answer.stderr ?? '');
  process.stdout.write(typeof answer.stdout === 'string' ? answer.stdout : (answer.stdout ?? []).map((l) => `${JSON.stringify(l)}\n`).join(''));
  process.exitCode = answer.code ?? 0;
}
