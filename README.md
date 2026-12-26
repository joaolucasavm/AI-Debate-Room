<div align="center">

# AI Debate Room

**Two AIs argue your case. A robot judge checks that they really agreed.**

[![License: MIT](https://img.shields.io/badge/license-MIT-4a4668)](LICENSE)
![Platform: Windows](https://img.shields.io/badge/platform-Windows-4a4668)
![Electron 45](https://img.shields.io/badge/Electron-45-4a4668?logo=electron&logoColor=white)
![Plain JavaScript](https://img.shields.io/badge/JavaScript-no%20framework-4a4668?logo=javascript&logoColor=white)
[![AI-assisted](https://img.shields.io/badge/AI--assisted-yes-d9a441)](#ai-assisted)

English | [Português](README.pt-BR.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
  <img src="docs/images/hero.png" alt="The debate room: a robot judge with a gavel at the top, the conversation below it, and one robot on each side" width="900">
</picture>

</div>

## About

Ask one AI for a decision and it tends to answer too soon. Put two together and they get polite: they agree to be nice, and the awkward concern from three messages ago quietly disappears.

AI Debate Room is a Windows app that makes that harder. You write a case and pick two AIs: Claude, GPT or Gemini, in any combination, even the same one twice. They debate in a room inspired by old handheld RPGs until both approve the same text. Then the judge reads the whole record, looks for shortcuts, and bangs the gavel.

Use it for choices with real trade-offs: a plan, an architecture, two ways to fix the same bug.

<div align="center">
  <img src="docs/images/ending.gif" alt="The end of a debate: the gavel falls, the DEBATE CLOSED stamp lands and the verdict window opens" width="800">
</div>

## Contents

- [Features](#features)
- [Getting started](#getting-started)
- [Usage](#usage)
- [How it works](#how-it-works)
- [Good to know](#good-to-know)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [AI-assisted](#ai-assisted)
- [License](#license)

## Features

The rules are enforced by code, not by asking the AIs nicely:

- **Blind openings.** Neither side sees the other's first answer before giving its own.
- **Objections do not vanish.** Only the side that raised one can close it, with a reason. Otherwise the judge rules on it.
- **Same version or no deal.** Every proposed result gets a number. Both sides must approve the same one, and "I approve" in the text counts for nothing.
- **A judge that needs evidence.** To send a debate back, it must quote the exact words. The app checks that somebody really wrote them.
- **You outrank everyone.** Step in at any time. Your message goes to both sides and cancels earlier approvals.
- **Nothing hidden.** The full conversation stays on screen, and **View raw** shows what each AI wrote and what the app sent it.
- **Your own accounts.** It uses the official command line tools, with your subscription login or an API key. The app has no server.

<div align="center">
  <img src="docs/images/objection.png" alt="A speech box with the OBJECTION! badge and the card that lists the open objection" width="640">
</div>

<br>

| Cream | Holo |
|---|---|
| ![The room in the Cream theme, with a warm light background](docs/images/room-cream.png) | ![The room in the Holo theme, with a near-black background](docs/images/room-holo.png) |

## Getting started

### Requirements

- Windows 11
- [Node.js](https://nodejs.org) 24, or 22.13 and later 22.x versions
- [Git](https://git-scm.com)

### Try the demo

No AI account is needed. It plays a recorded debate and uses no quota.

```
git clone https://github.com/joaolucasavm/ai-debate-room
cd ai-debate-room
npm install
npm run demo
```

## Usage

1. Install and log in to the command line tools of the AIs you want: Claude Code, Codex or Antigravity. [Connections](docs/CONNECTIONS.md) shows how.
2. Run `npm start`.
3. Pick side A, side B and the judge, write the case, add a folder or files if they help, and click **Start debate**.

![The home screen: side A, the judge and side B, each with AI, Model and Effort, above the case box](docs/images/home.png)

Real debates send real messages, so they spend your subscription quota or your API credit. The shortest possible debate takes five. Debates follow the language of your case; the buttons are always in English.

The result opens in **The Verdict**, ready to copy or save as Markdown. If you ask for files, such as a web page, a CSV, a script or a PDF, the app creates them after the approval and shows the folder, with buttons to open it or save them elsewhere. Word, Excel and images are not supported.

To build a normal Windows installer for yourself, run `npm run dist` and look in `dist/`. It is unsigned, so Windows may show a warning when you open it.

## How it works

```mermaid
flowchart TD
    A["Opening<br/>both sides answer blind"] --> B["Debate<br/>one message at a time"]
    B -->|"both approve the same version"| C["Review<br/>the judge reads everything"]
    B -->|"3 messages change nothing"| D["Tiebreak<br/>the judge rules"]
    D --> B
    C -->|"something was dodged"| B
    C -->|"honest agreement"| E["The Verdict"]
    C -->|"sent back a second time"| F["The Verdict, with reservations"]
```

There is no round limit. If the sides deadlock a third time, the app stops and asks you.

```
src/engine/       the rules of the debate, with no screen, network or CLI
src/providers/    one adapter per AI, plus a recorded one for the demo
src/app/          Electron main process, sessions, encrypted keys
src/ui/           home, room, ending, settings and themes
tests/            engine, adapters, sessions and the real window
```

| Built with | For |
|---|---|
| Electron and plain JavaScript | The app, with no interface framework |
| marked and DOMPurify | Showing AI text safely |
| Node's test runner and Playwright | Tests that use recorded AIs and spend no quota |

## Good to know

- **The AIs only read and search.** The app starts all three with file editing blocked. Files in a result are created by the app, in the session's own folder. Limits on what they can *read* vary: Codex, when you add sources, can read outside the folder you chose. See [Privacy and security](docs/PRIVACY-AND-SECURITY.md).
- **Your case and sources go to the companies behind the AIs you pick.**
- **Gemini by subscription has a catch.** Google's team has given contradictory answers about using that login inside other apps, and some mention account suspension. The app shows a notice first. An API key avoids the doubt.
- **Tested on** Windows 11 with Claude Code 2.1.358, Codex CLI 0.180.0 and Antigravity CLI 1.6.4, by subscription login. API key mode has automated tests with fake CLIs, but no real run yet.
- **Agreement is not truth.** Two AIs and a judge can still be wrong together. No appeals court is included.

## Documentation

- [How it works](docs/HOW-IT-WORKS.md): the engine, the judge, the message format, the code, and how to change things
- [Connections](docs/CONNECTIONS.md): install, log in, test, and fix each error
- [Privacy and security](docs/PRIVACY-AND-SECURITY.md): what is stored, what is sent, and what read-only really means
- [Changelog](CHANGELOG.md)

## Contributing

Ideas and bug reports are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. For security problems, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## AI-assisted

I did not build this alone. The idea, the rules of the debate, the room layout and the product decisions are mine. The code, the tests and the documentation were written with AI, mainly Claude Code, under my direction. AI agents also reviewed the project for security, and the problems they found were fixed before publishing.

## License

[MIT](LICENSE). Made by [João Lucas](https://github.com/joaolucasavm).

This project is not affiliated with or endorsed by Anthropic, OpenAI or Google. Product names are used only to identify the tools it works with. The characters are original.
