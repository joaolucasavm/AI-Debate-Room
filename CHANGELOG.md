# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org).

## [1.1.0] - 2026-12-25

### Added

- Debates can deliver files. Both sides approve them as part of the result, the judge reviews them, and the app creates them
- **The Verdict** lists the files and shows their folder, with **Open folder**, **Save as...** and **Save all to...**
- Any text format, plus PDF

## [1.0.2] - 2026-12-25

### Fixed

- Codex often refused to open the sources, because the rule against running commands also covered its only way to read files

## [1.0.1] - 2026-12-25

### Added

- Exact Claude versions in the model list, instead of names such as "opus"
- The app pauses when the CLI reports a model you did not choose, and **View raw** shows which one answered

### Fixed

- The Gemini list no longer shows models of other brands that Antigravity offers

## [1.0.0] - 2026-12-25

First version.

### Added

- Debates between Claude, GPT and Gemini, in any combination, with a separate judge
- Blind openings, tracked objections, numbered results and double approval, enforced by the engine
- Tiebreaks, and a final review with quotes checked against the record
- Pause, stop, step in, and reopen past sessions
- Subscription login or API key for each AI, with keys encrypted by Windows
- Cream and Holo themes, animated characters and the gavel ending
- Recorded demo that needs no account

### Security

- Source folders are never opened as an Antigravity workspace, because their hooks would run as commands
- Codex ignores saved command rules, connected apps, plugins and hooks

[1.0.0]: https://github.com/joaolucasavm/ai-debate-room
