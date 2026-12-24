# Working on Viajar

Shared instructions for coding agents. Read [CONTRIBUTING.md](CONTRIBUTING.md), then
[ARCHITECTURE.md](docs/ARCHITECTURE.md) before touching folder boundaries or data formats.
[docs/decisions.md](docs/decisions.md) says why things are as they are; amend it instead of
silently contradicting it.

## Invariants

- `src/core` is pure: no DOM, clock, network, storage or randomness. Dates come in as text
  (`YYYY-MM-DD`) and "now" as an argument.
- The map, travel times and weather are only used through `src/core/providers.ts`.
- Every text the traveller reads exists in Spanish (Argentina, voseo) and English, written
  together with `t({ es, en })` or in the catalogue.
- Colors, radii and durations are tokens in `src/ui/styles.css`. Touch targets are at least
  44 px. Text meets WCAG AA in every theme, light and dark.
- A number is either measured, with its source, or shown as our estimate. Never invent an
  opening date, a price or a road's condition. What expires carries the day it was checked.
- Texts in the catalogue are our own words: never copied or closely paraphrased.
- This repository is public: no real person's trip, dates or preferences in it, examples and
  tests included.
- Storage keys and cache names start with `viajar`: other apps share the origin.

## Autonomy

The owner allows agents to merge their own pull requests once CI is green; `main` deploys.
Paid services, accounts and repository settings need his word first.
