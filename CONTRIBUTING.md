# Contributing

Thanks for taking a look. This is a small personal project, so answers may take a few days.

## Reporting a bug

Open an issue with the bug template. Say what you did, what happened and what you expected, with the version of the CLI involved. Remove private content first: `debate.json` contains the whole session.

For anything about security, follow [SECURITY.md](SECURITY.md).

## Suggesting a change

Open an issue before a large change, so nobody works for nothing. The app is small on purpose: file editing by the AIs, accounts, cloud sync and more than two sides are out of scope.

## Setting up

```
npm install
npm run demo
```

## Before a pull request

```
npm test
npm run test:app
```

Both use recorded AIs and spend no quota. `npm run check -- <ai>` sends real messages, so run it only when you change an adapter.

A few rules keep the project safe and simple:

- The engine (`src/engine/`) knows nothing about the screen, the network or the CLIs.
- Text from users and AIs reaches the CLIs through stdin, never on a command line.
- AI output is untrusted: it goes through `src/ui/markdown.js` before reaching the screen.
- Interface texts live in `src/ui/strings.js`.
- New behavior in the engine or in an adapter comes with a test.
- No new dependency without a clear need.
- AI-assisted contributions are fine. Say so, and review what you send.
