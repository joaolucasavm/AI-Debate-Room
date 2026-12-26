# How it works

[Back to the README](../README.md)

- [The flow](#the-flow)
- [What the engine guarantees](#what-the-engine-guarantees)
- [The message protocol](#the-message-protocol)
- [The judge](#the-judge)
- [Who receives what](#who-receives-what)
- [The code](#the-code)
- [Changing things](#changing-things)
- [Tests](#tests)

## The flow

| Phase | What happens | Ends when |
|---|---|---|
| `opening` | Both sides answer the case without seeing each other, each with a proposal | Both answers have arrived |
| `debate` | One message at a time. Who goes first is drawn at random | Both approve the same version, or the debate deadlocks |
| `tiebreak` | Only in a deadlock. The judge rules between positions already on the table | The rulings are recorded, and the debate goes on |
| `review` | The judge reads the whole record and approves it or sends it back | Approved, or sent back |
| `closed` | Gavel, stamp and the verdict window | |

A session can also be `paused` (by you, by an error, or because it needs your decision) or `stopped`. Both can be resumed.

The shortest debate takes five messages: two openings, one side writes the result, the other approves it, the judge reviews. That is a good outcome, not a bug. Corrections add messages.

**Pause** waits for the current message to finish. **Stop** ends it at once. Everything already said is saved in both cases, and a debate that was open when the app closed waits for you in **Past sessions**.

## What the engine guarantees

These rules live in [`src/engine/debate.js`](../src/engine/debate.js). The AIs cannot talk their way around them.

1. **Blind openings.** No opening is delivered until both exist. If one fails, it is retried alone, still blind.
2. **An opening cannot create a version.** It was written before hearing the other side.
3. **Objections stay until they are closed.** `resolved` means the proposal changed. `withdrawn` means the side that objected was wrong. Only that side can use them, and both need a reason. The judge can also rule. A ruling cannot be undone by a side.
4. **Double approval of one version.** Results are numbered v1, v2 and so on. Writing one counts as the author's approval. A new version clears the other side's approval.
5. **No approval over your own open objection.** The app refuses it and asks for a corrected block once.
6. **A sustained objection strikes the other side's version.** That version cannot be approved until it is corrected.
7. **Deadlock.** Three debate messages in a row with no new objection, no change in an objection and no new version call the judge. From the third deadlock on, the app pauses and asks you.
8. **The user decides.** Your message goes to both sides on their next turn and cancels approvals. During a review or a tiebreak, it moves the session back to the debate.
9. **No guessing.** A missing or broken block never counts as approval. The app asks for the block once, then pauses with **Retry**.

![A message with the OBJECTION! badge and the card that lists the objection](images/objection.png)

## The message protocol

An AI writes freely in Markdown. A proposed final result goes between `<output>` and `</output>`, with the opening tag at the start of a line. Every message ends with a `court` block:

````
```court
{"objections":[{"id":"A1","status":"open","text":"...","reason":""}],"approve":null}
```
````

- `id`: the letter of the side and a number.
- `status`: `open`, `resolved` or `withdrawn`.
- `approve`: the version number being approved, or `null`.

The judge ends with one of these:

```json
{"verdict":"remanded","summary":"...","quotes":[{"message":3,"quote":"...","problem":"..."}]}
```

```json
{"rulings":[{"objection":"A2","ruling":"sustained","reason":"..."}],"prefer_output":null}
```

The first is for a review, where `verdict` is `approved` or `remanded`. The second is for a tiebreak, where `ruling` is `sustained` or `overruled`. `prefer_output` picks a version. It is required when versions exist and no objection is open.

An output can carry files, each between tags on their own lines:

```
<file name="site/index.html">
full content
</file>
```

Files are part of the version, so both sides approve them and the judge reads them. If a name is unsafe, a tag is broken or a format is not text, the app refuses the whole output, creates no version and tells both sides why. A `.pdf` is written in Markdown and converted by the app. The rules are in [`src/engine/files.js`](../src/engine/files.js). When the debate closes, [`src/app/delivery.js`](../src/app/delivery.js) creates the files in the session's `result` folder. It never replaces a file that is already there.

The parser is in [`src/engine/court-block.js`](../src/engine/court-block.js). In the room, the block appears as a readable card. **View raw** shows it as written, along with what the app sent, the tools used, and any correction.

## The judge

The judge is a third AI with its own model, effort and prompt. By default the app suggests the AI that is not debating. It starts fresh each time it is called and does not follow the debate live.

**Review**, at the end of every debate. The judge gives no opinion on the subject. It looks for agreement without a reason, abandoned objections, a result that differs from what was agreed, parts of the case nobody answered, and research that was claimed but never happened. For that last one, the app hands it the log of tools each side really used.

To send a debate back, the judge must quote the record. The app checks that every quote exists in the message it names, ignoring spaces and Markdown marks. An invented quote is refused once. If it happens again, the session pauses with **Retry**.

- First time sent back: both sides receive the quotes, and the debate reopens.
- Second time: the session closes **With reservations**, and the reasons appear above the result.

**Tiebreak**, only in a deadlock. The judge must rule on every open objection, choosing between positions already presented.

The app calls the sides "A" and "B" and does not tell the judge which AI is which. A side could still reveal itself in its own text.

![The Verdict window over the center of the room, with the final result and its buttons](images/verdict.png)

## Who receives what

Each side keeps its own conversation inside its CLI. The app sends only what that side has not seen yet, never the full history again. That is where the tokens are saved.

- **First message to a side:** the participant prompt, its letter, the case, the list of sources, and how to deliver files. Claude gets the prompt as a system prompt on every call. Codex and Gemini get it once, at the top of the first message.
- **Later messages:** unseen messages in full, your interventions, rulings, who approved what, and the open objections. The full result is repeated only when an older version is back in play.
- **The judge:** the whole record, but only when it is called.

A cursor per side tracks what was delivered. Each delivery frames messages with a new random key, so an AI cannot convincingly fake a message from someone else. The texts are built in [`src/engine/messages.js`](../src/engine/messages.js).

## The code

Electron and plain JavaScript, with no interface framework.

```
prompts/          participant.md and judge.md
src/engine/       the rules: debate.js, court-block.js, messages.js, files.js
src/providers/    one adapter per CLI, a recorded AI for the demo, and spawn.js
src/app/          Electron main process, sessions, created files, encrypted keys
src/ui/           home, room, ending, settings, themes and every text (strings.js)
scripts/check.js  real connection test
tests/            engine, adapters, sessions, app window, recordings
assets/           judge, characters, effects, sounds, icon
```

The engine knows nothing about the screen, the network or the CLIs. It receives three functions: `call` talks to an AI, `save` stores the state, `emit` tells the screen.

Every adapter offers `check()`, `models()`, `send()` and `cancel()`. A CLI process starts for each message, without a terminal window, and resumes that side's conversation by its ID. Message text goes through stdin, never on the command line.

## Changing things

### The rules

The defaults are at the top of `src/engine/debate.js`:

| `RULES` | Default | Meaning |
|---|---|---|
| `deadlockAfter` | `3` | Messages in a row that change nothing before a deadlock |
| `userDecidesAtTiebreak` | `3` | From this deadlock on, the app asks you instead of the judge |
| `reservationsAtRemand` | `2` | The time sent back that closes with reservations |
| `pickFirst` | random | Returns `'A'` or `'B'` |

Some tests assume these values. Update them together.

### The prompts

Open **Settings** and click **Open prompts folder**. Edit `participant.md` or `judge.md`. Changes apply to new debates, because each session keeps the prompts it started with. **Restore defaults** replaces your edits.

Keep the instructions about the `court` block, or the app will not be able to read the answers.

If you change the files in the repository's `prompts/` folder instead, the app keeps using its existing copy until you click **Restore defaults**.

### The cast

The characters are Spark (Claude), Boombox (GPT) and Sprout (Gemini).

**To redraw them,** replace the PNG files in `assets/cast-original/`, keeping the names: `spark-idle.png`, `spark-blink.png`, `spark-talk.png`, `spark-happy.png`, and the same for `boombox` and `sprout`.

**To add a second cast just for yourself,** create `assets/cast-brands/` with `claude.png`, `gpt.png` and `gemini.png`. Add all three. Poses are optional: `claude-talk.png`, `claude-blink.png`, `claude-happy.png`, and so on. Restart the app and a **Cast** choice appears in **Settings**. Git ignores this folder and `npm run dist` leaves it out of the installer, so these pictures stay on your computer.

**To add another named cast,** change four places: the folder list and `saveSettings` in `src/app/main.js`, the names and folder in `src/ui/cast.js`, the `casts` list in `src/ui/strings.js`, and, if the pictures need other sizes, `src/ui/themes.css`. The **Cast** choice in `src/ui/settings.js` currently shows only when `assets/cast-brands/` has pictures, so adjust that too.

## Tests

| Command | What it does | Spends quota |
|---|---|---|
| `npm test` | Engine, adapters with fake CLIs, sessions and files | No |
| `npm run test:app` | Opens the real window with recorded debates | No |
| `npm run demo` | Plays a recorded debate | No |
| `npx electron . --demo=demo-pt` | Plays a recording in Portuguese | No |
| `npx electron . --demo=files` | Plays a recording that delivers three files | No |
| `npx electron . --demo=reservations` | Plays a recording with a tiebreak and reservations | No |
| `npm run check -- claude` | Real messages to one AI. See [Connections](CONNECTIONS.md#test-a-connection) | **Yes** |

The recordings are JSON files in `tests/fixtures/`.
