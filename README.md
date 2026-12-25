# AI Debate Room

[Português](README.pt-BR.md)

**Two AIs argue your case. A robot judge checks that they really agreed.**

![The debate room: a robot judge with a gavel at the top, the conversation below it, and one character on each side](docs/images/hero.png)

Ask one AI for a decision and it tends to answer too soon. Put two together and they get polite: they agree to be nice, and the awkward concern from three messages ago quietly disappears.

AI Debate Room is a Windows app that makes that harder. You write a case and pick two AIs: Claude, GPT or Gemini, in any combination, even the same one twice. They debate in a room inspired by old handheld RPGs until both approve the same text. Then the judge reads the whole record, looks for shortcuts, and bangs the gavel.

Use it for choices with real trade-offs: a plan, an architecture, two ways to fix the same bug.

## See it in two minutes

You need Windows and [Node.js](https://nodejs.org) 24, or 22.13 and later 22.x versions. No AI account is needed for the demo.

```
git clone https://github.com/joaolucasavm/ai-debate-room
cd ai-debate-room
npm install
npm run demo
```

The demo plays a recorded debate and uses no quota. Real debates follow the language of your case; the buttons are always in English.

## Run a real debate

1. Install and log in to the command line tools of the AIs you want: Claude Code, Codex or Antigravity. [CONNECTIONS.md](docs/CONNECTIONS.md) shows how. An API key works too.
2. Run `npm start`.
3. Pick side A, side B and the judge, write the case, add a folder or files if they help, and click **Start debate**.

Real debates send real messages, so they spend your subscription quota or your API credit. The shortest possible debate takes five.

There is no download yet. To get a normal Windows installer, run `npm run dist` and look in `dist/`. It is unsigned, so Windows may show a warning when you open it.

## How a debate goes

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

The rules are enforced by code, not by asking the AIs nicely:

- **Blind openings.** Neither side sees the other's first answer before giving its own.
- **Objections do not vanish.** Only the side that raised one can close it, with a reason. Otherwise the judge rules on it.
- **Same version or no deal.** Every proposed result gets a number. Both sides must approve the same one, and "I approve" in the text counts for nothing.
- **The judge needs evidence.** To send a debate back, it must quote the exact words. The app checks that somebody really wrote them.
- **You outrank everyone.** Step in at any time. Your message goes to both sides and cancels earlier approvals.

There is no round limit. If the sides deadlock a third time, the app stops and asks you.

![The end of a debate: the gavel falls, the DEBATE CLOSED stamp lands and the verdict window opens](docs/images/ending.gif)

The result opens in **The Verdict**, ready to copy or save as Markdown. The full conversation stays on screen, and **View raw** shows what each AI wrote and what the app sent it.

| Cream | Holo |
|---|---|
| ![The room in the Cream theme, with a warm light background](docs/images/room-cream.png) | ![The room in the Holo theme, with a near-black background](docs/images/room-holo.png) |

## Good to know

- **The AIs only read and search.** The app starts all three with file editing blocked. Limits on what they can *read* vary: Codex, when you add sources, can read outside the folder you chose. See [PRIVACY-AND-SECURITY.md](docs/PRIVACY-AND-SECURITY.md).
- **Your case and sources go to the companies behind the AIs you pick.** The app has no server of its own.
- **Gemini by subscription has a catch.** Google's team has given contradictory answers about using that login inside other apps, and some mention account suspension. The app shows a notice first. An API key avoids the doubt.
- **Tested on** Windows 11 with Claude Code 2.1.358, Codex CLI 0.180.0 and Antigravity CLI 1.6.4, by subscription login. API key mode has automated tests with fake CLIs, but no real run yet.
- **Agreement is not truth.** Two AIs and a judge can still be wrong together. No appeals court is included.

## Documentation

- [How it works](docs/HOW-IT-WORKS.md): the engine, the judge, the message format, the code, and how to change things
- [Connections](docs/CONNECTIONS.md): install, log in, test, and fix each error
- [Privacy and security](docs/PRIVACY-AND-SECURITY.md): what is stored, what is sent, and what read-only really means

## Trademarks

This project is not affiliated with or endorsed by Anthropic, OpenAI or Google. Product names are used only to identify the tools it works with. The characters are original.

## License

[MIT](LICENSE). Made by [João Lucas](https://github.com/joaolucasavm).
