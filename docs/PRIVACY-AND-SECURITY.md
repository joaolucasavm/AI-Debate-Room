# Privacy and security

[Back to the README](../README.md)

The short version: the app has no server, no account and no telemetry of its own. Your case and what the AIs read go to the companies behind the AIs you choose. Sessions are saved on your computer as plain, unencrypted text.

## What is stored, and where

Everything is in `%APPDATA%\AI Debate Room`. Paste that into the File Explorer address bar to open it. The demo uses a separate folder, `%APPDATA%\AI Debate Room Demo`.

| Path | Content |
|---|---|
| `sessions\<id>\debate.json` | The full session: case, source paths, prompts, messages, what was sent, tools used |
| `sessions\<id>\transcript.md` | The conversation, readable |
| `sessions\<id>\verdict.md` | The result, once the debate closes |
| `sessions\<id>\result\` | Files of the result, if the debate delivered any |
| `sessions\<id>\workspace\` | The folder where the CLIs run, with copies of loose files you added |
| `sessions\<id>\instructions-*.md`, `gemini-settings-*.json` | Files prepared for Claude and Gemini calls. No keys in them |
| `prompts\` | Your editable copy of the prompts |
| `settings.json` | Theme, sound, cast, last choices, and subscription or API key for each AI |
| `keys.json` | API keys, encrypted |
| `connection-test\` | Work folder of **Test connection** |

Electron also keeps its usual browser files there.

**To delete a debate,** close the app and delete its folder in `sessions\`. There is no delete button.

**The CLIs keep their own records.** Claude Code, Codex and Antigravity may save conversations in their own folders and in your account, under their own rules. Deleting a session here does not delete those.

## API keys

- Keys are encrypted with Electron's `safeStorage`, which on Windows relies on your Windows account. Another Windows user cannot read them. A program already running as you might.
- A saved key is never shown again and never sent back to the screen.
- Each key goes only to its own AI's process, as an environment variable. It is not placed on the command line or in session files, and it is removed from error messages.
- **Remove key** in **Settings** deletes it.

In **Subscription** mode the app stores no login. The CLI keeps it.

## What is sent, and to whom

| Who receives | What |
|---|---|
| The company behind each side: Anthropic for Claude, OpenAI for GPT, Google for Gemini | The prompt, the case, source paths, the other side's messages, your interventions, the judge's rulings, and any source content that AI reads |
| The company behind the judge | The judge prompt, the case, source paths, the whole record of the debate, and any source content the judge reads |
| Search engines and websites | Whatever the AIs search for or open |

So with three different AIs, three companies see your case. A folder path can also contain your Windows user name. The rules on retention and training are those of your plan or API contract with each company.

The app itself contacts no one else. It opens a link in your browser only when you click it.

**Do not add sources you are not allowed to share with those companies.** Watch for passwords, `.env` files and customer data inside a folder before you add it.

## Read-only, and its limits

**What the app does.** It starts each CLI with editing off: Claude gets only read and search tools, Codex runs in a read-only sandbox, and Gemini runs in plan mode with writing and commands denied. The real connection test asks each AI to change a file and checks that nothing changed.

**What that does not promise:**

- **The CLI enforces it.** The app asks for these limits, but each vendor's tool applies them. A bug or a change there can weaken them.
- **Codex can read more than you added.** With sources, its sandbox stops writing but does not limit which files on the computer it can read. Without sources, its command tool is switched off.
- **Reading plus web access is a risk.** A malicious file or web page could try to persuade an AI to put private text in a search or a link. The prompts say that sources are information, not instructions, but a prompt is not a wall.
- **Source folders can carry traps.** Antigravity CLI 1.6.4 runs commands found in the `.agents` folder of any workspace, [even an untrusted one](https://github.com/google-antigravity/antigravity-cli/issues/1400). The app never opens your source folder as a workspace, and a test guards that. Even so, be careful with folders downloaded from strangers.
- **Files in a result were written by AIs.** The app creates them only inside the session's `result` folder, refuses names that would leave it, and never opens or runs them. Read any code, page or command before you open or run it.

If a file must stay secret, the safest choice is to debate without sources, or on a computer or Windows account that does not have it.

## Inside the app

- AI text is treated as untrusted. HTML is shown as text, remote images do not load, and the result is sanitized with DOMPurify.
- The window runs sandboxed, with context isolation on, Node.js access off, and a policy that blocks outside content.
- Message text reaches the CLIs through stdin, never on a command line. Model names and efforts are validated.
- The installer from `npm run dist` is unsigned. Prefer one you built yourself.

## Report a problem

**Security problem:** open the repository's **Security** tab on GitHub and choose **Report a vulnerability**. If that button is not there, open an issue that says only that you found a security problem and would like a private way to describe it. Leave the details out.

**Anything else:** open a normal issue with the app version, the CLI version, and the text under **Details**. Remove private content first. Never attach `keys.json`, and look inside `debate.json` before sharing it: it contains the whole session.
