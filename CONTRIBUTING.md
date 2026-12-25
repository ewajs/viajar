# Contributing

Viajar is a static web app that its owner must be able to follow whole: prefer explicit code,
familiar platform mechanisms and small changes over cleverness.

1. **Simple over complex.** No abstraction or option until a second real use needs it.
2. **Pure logic, edges outside.** Planning, dates and parsing are pure functions in
   `src/core`; network, storage, the clock and the DOM stay at the edges.
3. **Honest data.** See the invariants in [AGENTS.md](AGENTS.md).
4. **The code documents itself.** TSDoc on exports is the reference; `docs/` explains how the
   pieces fit and why.

Branch from `main` (`feat/`, `fix/`, `docs/`, `data/`, `chore/`), conventional commits, one
purpose per pull request. `npm run check` must pass, and UI changes are tried in a browser at
390×844 and on desktop. A change that makes a doc wrong fixes the doc.

| Command                   | Does                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------ |
| `npm run dev`             | Dev server at `/viajar/`; append `-- --host` to try a phone                          |
| `npm run check`           | Format, lint, types, catalogue and unit tests: what CI runs                          |
| `npm run data`            | Checks `data/` and compiles it into `public/data/`                                   |
| `npm run data:photos`     | Fetches the photos the catalogue names, with author and licence                      |
| `npm run data:climate`    | Fetches each place's monthly climate; resumable over days                            |
| `npm run data:popularity` | Fetches each place's Wikipedia page views                                            |
| `npm run data:balance`    | Plans hundreds of different trips and shows whether some region or place is favoured |
| `npm run data:roads`      | Chooses the road network's legs; see the roads guide first                           |
| `npm run data:fuel`       | Every fuel station; see the roads guide                                              |
| `npm run e2e`             | Builds, then the browser tests on two phones and a desktop                           |
| `npm run icons`           | Redraws the icon                                                                     |

Photos, climate and popularity use the network and are run by hand:
see [the pipelines guide](docs/guides/pipelines.md).

Code, comments and docs are in English. TypeScript is strict, with no `any`; check outside
data where it enters. A new dependency must remove real complexity: say in the PR what it
saves, its licence and its size.
