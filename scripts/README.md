# Utility scripts

Use the package commands where available. The scripts behind them live here.

| Tool                  | Purpose                                                           | Guide                                                    |
| --------------------- | ----------------------------------------------------------------- | -------------------------------------------------------- |
| `pnpm docs:check`     | Check local Markdown links and prevent tracked private references | [Development](../docs/DEVELOPMENT.md)                    |
| `pnpm perf`           | Build and measure the rendering benchmark                         | [Performance log](../docs/technical/perf-log.md)                |
| `pnpm perf:load`      | Time the menu and match loading on a shaped phone and desktop line | [Performance log](../docs/technical/perf-log.md)              |
| `pnpm perf:coach-device` | Time Hard's search on a real Android phone                     | [Hard on a real phone](../docs/technical/coach-device.md)       |
| `pnpm gallery:shots`  | Capture the match HUD in the real game                            | [Visual design](../docs/design/visual-design.md)         |
| `scripts/page-shots/` | Capture application pages for the gallery                         | [Capture configuration](page-shots/playwright.config.ts) |
| `scripts/sprites/`    | Build and render player and stadium art                           | [Art pipeline](sprites/README.md)                        |
| `pnpm e2e:seeds`      | Inspect and maintain deterministic outcome seeds                  | [E2E testing](../docs/E2E_TESTING.md)                    |
| `pnpm e2e:replay`     | Replay a scenario or diagnostic recording                         | [E2E testing](../docs/E2E_TESTING.md)                    |
| `scripts/coach/`      | Rebuild the real per-race rates behind the coach standards        | [Simulations](../docs/SIMULATION.md)                     |
