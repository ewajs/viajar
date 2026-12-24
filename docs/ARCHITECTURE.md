# Architecture

```
data/places/*.yaml ─┐
scripts/ (photos, climate, roads, terrain) → data/generated, public/ ─┤ npm run data
                                                                      ▼
                    public/data/*.json → providers ─┐
localStorage, links ────────────────────→ data ─────┤
                                                    ▼
          main.ts ──► core (state, planner) ──► ui (panels) + map
             ▲                                        │
             └──────────── actions ◄──────────────────┘
```

| Folder          | What it holds                                                        | May import |
| --------------- | -------------------------------------------------------------------- | ---------- |
| `src/core`      | The domain: places, trips, the planner, dates. Pure                  | itself     |
| `src/providers` | Travel times and weather, behind core's contracts                    | core       |
| `src/map`       | The map, behind core's contract; the only folder that knows MapLibre | core       |
| `src/data`      | Storage and share links                                              | core       |
| `src/ui`        | Lit components and the design tokens                                 | core, i18n |
| `src/i18n`      | The two languages                                                    | core       |
| `src/main.ts`   | Wires them together                                                  | all        |
| `scripts`       | Build data; run on Node, by hand except `npm run data`               | core       |

ESLint enforces the table. State flows one way: an event becomes an action, a pure reducer
returns the new state, it is saved, and the views are given it.

## Data

- `data/places/<province>.yaml`: written by hand. The contract is `Place` in
  [`src/core/places.ts`](../src/core/places.ts); [the data guide](guides/data.md) explains it.
- `data/generated/`: written by scripts and committed, so a build needs no network.
  [The pipelines guide](guides/pipelines.md) covers photos, climate and popularity.
- `public/data/`: compiled by `npm run data`, not committed.
