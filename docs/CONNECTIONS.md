# Connections

[Back to the README](../README.md)

The app talks to each AI through its official command line tool (CLI). Install only the ones you want: one is enough, since the same AI can take all three seats.

- [Install and log in](#install-and-log-in)
- [Subscription or API key](#subscription-or-api-key)
- [What each AI may read or do](#what-each-ai-may-read-or-do)
- [Test a connection](#test-a-connection)
- [Known limits](#known-limits)
- [Troubleshooting](#troubleshooting)

![The home screen: side A, the judge and side B, each with AI, Model and Effort, above the case box](images/home.png)

## Install and log in

Run these in PowerShell. After installing, open a new terminal, log in, and restart AI Debate Room so it finds the new program.

| AI in the app | Tool | Tested version |
|---|---|---|
| Claude | Claude Code | 2.1.358 |
| GPT | Codex CLI | 0.180.0 |
| Gemini | Antigravity CLI | 1.6.4 (the app requires 1.2.16 or newer) |

Install commands can change. The official pages have the last word.

### Claude Code

[Official instructions](https://code.claude.com/docs/en/setup)

```powershell
irm https://claude.ai/install.ps1 | iex
```

```powershell
claude auth login
```

### Codex

[Official instructions](https://github.com/openai/codex#readme)

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"
```

```powershell
codex login
```

### Antigravity (Gemini)

[Official instructions](https://antigravity.google/docs/cli/install)

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

Then run `agy` once and sign in.

> **Before you use Gemini by subscription:** Google's team has given contradictory answers about using that login inside other apps, and some mention account suspension. The app runs nothing on that login until you click **I understand, use my subscription**. An API key avoids the doubt.

## Subscription or API key

Open **Settings** and choose for each AI:

- **Subscription** uses the login of its CLI. The app removes API keys and related billing variables from the environment of the process, so a forgotten key does not turn into a bill.
- **API key** uses a key you paste and save with **Save key**. It is billed by the provider. The key goes only to that AI's own process.

The app never switches model or billing mode by itself, not even when a limit is reached.

API key mode has automated tests with fake CLIs, but it has not been used with real keys yet.

For Claude and Codex, "API key saved" means only that a key is stored. **Test connection** tells you whether it works. It sends one short real message.

## What each AI may read or do

All three can search the web and read the sources you add. A folder is read where it is. Loose files are copied into the session. Editing files is blocked for all three.

| | How writing is blocked | Commands | What limits reading |
|---|---|---|---|
| **Claude** | Only read and search tools are enabled | None | Claude Code's restricted mode keeps file tools to the session's work folder, the folder you added and some of its own files |
| **Codex** | Read-only sandbox | With sources, only inside that sandbox, because that is how Codex reads files. Without sources, the command tool is off | **With sources, nothing limits it.** The sandbox stops writing, not reading |
| **Gemini** | Plan mode, and rules that deny writing | Denied | The app allows only the session's work folder and the folder you added |

Extras such as your own MCP servers, connected apps, plugins, hooks, memories and command rules you approved in Codex are switched off where each CLI allows it. The honest limits of all this are in [Privacy and security](PRIVACY-AND-SECURITY.md#read-only-and-its-limits).

## Test a connection

The quick way is **Test connection** in **Settings**.

The complete way is the script below. It sends five short tasks to one AI and spends a little of its quota.

```
npm run check -- claude
npm run check -- codex
npm run check -- gemini
```

You can add a model and an effort: `npm run check -- claude sonnet low`.

It prints `PASS` or `FAIL` for seven checks: login, models, a long text with accents, memory, reading a file, web search, and not being able to write. If login or models fail, no message is sent.

To test an API key, set the variable and add `--api-key`:

```powershell
$env:ANTHROPIC_API_KEY = "your-key"
npm run check -- claude --api-key
```

Use `CODEX_API_KEY` for Codex and `GEMINI_API_KEY` for Gemini. If the variable is empty, the script stops instead of using your subscription.

For Gemini, running it without `--api-key` uses your Google login directly.

## Known limits

- Windows only. Tested on Windows 11.
- Gemini runs one call at a time. With Gemini on both sides, the openings come one after the other, still blind.
- The list of Claude models is fixed in the app, with exact versions such as Opus 5.6 or Sonnet 5.5. For anything else, choose **Other model...** and type the full name. Some models may need usage credits on your plan. Codex and Gemini lists come from their CLIs.
- Claude Code reports which model answered and Antigravity which one it started. If it is not the one you chose, the app pauses instead of using the answer. Codex reports nothing, so the app can only show what it asked for. **View raw** shows this for every message.
- CLIs change. An update can rename a flag and break a connection until the adapter in `src/providers/` is fixed.
- One debate at a time.

## Troubleshooting

When something fails in a debate, the session pauses and a card explains why. Nothing already said is lost. Open **Details** on the card to read what the CLI reported.

### In the room

| Card | Cause | What to do |
|---|---|---|
| **Login needed** | The AI is logged out, or its key was refused | Log in again with the commands above, or save a new key in **Settings**. Then **Retry** |
| **Usage limit reached** | The provider refused the request: plan limit, rate limit, no credit, or overload | Wait for the limit to reset, then **Retry** |
| **Connection lost** | The AI could not be reached | Check the internet, a VPN or a proxy, then **Retry** |
| **App not found** | The CLI is not on the `PATH`, or Antigravity is too old | Install or update it. If you just did, restart AI Debate Room and open the debate from **Past sessions** |
| **Confirmation needed** | Gemini by subscription was not confirmed | In **Settings**, click **Test connection** under Gemini and accept the notice, or switch to an API key |
| **Another model answered** | The CLI used a model you did not choose | **Retry**, or start a new debate with another model |
| **Unreadable answer** | A side did not end with a valid block, even after being asked again | **Retry** asks for the block again and keeps the message. If it keeps happening, try a stronger model or restore the default prompts, in a new debate |
| **Unreadable ruling** | The judge gave an invalid block or quoted something nobody wrote | **Retry** runs the judge again |
| **Something went wrong** | Any other error from the CLI | Read **Details**. An unknown option usually means the CLI is outdated. See also the path problem below |
| **Your decision is needed** | Third deadlock, or a later one | Write your decision in the box and click **Send**, or click **Resume** to let them keep trying |
| **Court is in recess** | You paused, or the app closed during the debate | Click **Resume** |
| **Debate stopped** | You clicked **Stop** | Click **Resume** whenever you like |

### On the home screen

| Message | What to do |
|---|---|
| **Not logged in** | Log in to the CLI, or save a key in **Settings** if that AI is set to **API key** |
| **Not installed or too old** | Install or update the CLI, then restart the app |
| **Needs your confirmation** | Click **Start debate** or **Test connection** to see the Gemini notice |
| **No connection** or **Usage limit reached** | Same as in the room |
| **Not available** | Open **Settings** to read the full error |
| **Write the case first.** | The case box is empty |
| **This login is billed by use** | The CLI is logged in with an API or Console account, not a subscription. Log out and in again with your subscription, or choose **API key** in **Settings** if you do want to pay by use |
| **Choose a model for each seat.** | A model is missing |
| **Gemini is ready. Check its model and start again.** | You accepted the notice and its models have just loaded. Click **Start debate** again |
| **Not ready: ...** | One of the chosen AIs has a problem listed above |

### In Settings

| Message | What to do |
|---|---|
| **This does not look like an API key.** | The key is shorter than 8 characters or has spaces in it. Copy it again |
| **Windows could not encrypt the key, so it was not saved.** | Windows encryption is not available for this account. Use **Subscription** |

### "This path or name has a character that cmd.exe cannot receive safely"

Some installs provide a CLI only as a `.cmd` file, which cannot safely receive paths with characters such as `%`, `&`, `!` or `^`. Rename the source folder, or reinstall the CLI with the commands above so it provides an `.exe`.
