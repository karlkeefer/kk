# karlkeefer.com

A one-page site over a moon photo, which a WebGL shader animates: each link
has its own effect, and Keef Le Beef plays a synthesized beat.

## Develop

Needs Node 24+ (`mise install` picks up the version in `mise.toml`).

```sh
npm install
npm run dev         # local server with hot reload
npm run check       # typecheck, unit tests, build
npm run test:e2e    # build, then browser tests (first run: npx playwright install chromium)
```

## Layout

| Path | What |
| --- | --- |
| `index.html` | The page; each link's `data-fx` picks its effect |
| `src/main.ts` | Entry: starts the background, or falls back to the CSS one without WebGL |
| `src/background.ts` | The render loop, tying input, animation, audio and rendering together |
| `src/animation.ts` | Effect weights and easing, ambient cycle, adaptive resolution (pure) |
| `src/layout.ts` | Where the moon and the envelope land on screen (pure) |
| `src/input.ts`, `src/active-link.ts` | Hover, touch and keyboard focus to the active link |
| `src/modes.ts`, `src/config.ts` | Effect ids and tunable constants |
| `src/gl/` | WebGL renderer and the GLSL shaders; constants reach GLSL as `#define`s |
| `src/audio/` | The beat: pattern (pure), synth voices, player |
| `public/` | Copied as is: photo, favicon, CNAME, travel map, `.well-known` |
| `e2e/` | Playwright tests against the production build |

Unit tests sit next to the code (`*.test.ts`) and run in Vitest.

## Deploy

Pushes to `master` run CI, then publish `dist/` to GitHub Pages. The repo's
Pages source must be set to **GitHub Actions**.
