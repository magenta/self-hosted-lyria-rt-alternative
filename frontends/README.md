# Lyria RealTime demo apps (on Magenta RealTime 2)

The original Lyria RealTime demo apps from Google AI Studio, running unchanged
against this self-hosted Magenta RealTime 2 server instead of the retired
Lyria RealTime API:

| App | Path | What it is |
| :--- | :--- | :--- |
| PromptDJ | `/apps/promptdj/` | Text prompts with weight sliders, plus temperature / guidance / top-k settings |
| PromptDJ MIDI | `/apps/promptdj-midi/` | The original 4×4 knob grid with MIDI CC mapping |
| Prompt DJ Kaoss | `/apps/prompt-dj-kaoss/` | Kaoss-pad style XY surface blending four prompts |
| Lyria Snake | `/apps/lyria-snake/` | Snake game that steers the music as you eat genres |

The server's own PromptDJ MIDI (at `/`, in `app/static/`) adds a model picker,
warm-up progress and an HTTP fallback. Every page has a switcher in the bottom
left corner to jump between apps and (on the apps above) pick the MRT2 model.

## How they connect

The sources here are the AI Studio exports with no app code changes. AI Studio
apps already talk to the Lyria RealTime API through `genaiProxy.ts`, a drop-in
`@google/genai` shim that tunnels `ai.live.music.connect(...)` sessions over a
same-origin WebSocket (`/api/live-ws`). The MRT2 server implements that
protocol (see `app/lyria_compat.py`), so the apps work as-is. The build
(`apps.config.mjs`) only:

1. points `@google/genai` imports (Prompt DJ Kaoss) at the same shim,
2. replaces `process.env.GEMINI_API_KEY` with a placeholder (no key is needed),
3. drops the CDN import map (Lyria Snake), since Vite bundles `lit`, and
4. adds the shared app switcher (`/static/switcher.js`).

Lyria Snake ships its own small WebSocket protocol (`/ws/music`), which the
server implements too.

Lyria `musicGenerationConfig` maps onto MRT2 where there is an equivalent:
`temperature`, `topK` and `guidance` (style guidance). `bpm`, `density`,
`brightness`, `scale`, `muteBass`, `muteDrums`, `onlyBassAndDrums`, `seed` and
`musicGenerationMode` are ignored for now.

## Rebuilding

The built apps are committed under `app/static/apps/`, so running the server
needs no Node.js. After editing an app:

```bash
cd frontends
npm install
npm run build                      # all apps -> ../app/static/apps/<name>/
npm run build -- promptdj          # or just one
```

Hot-reload development against a running server (`python -m app.server --port 8080`):

```bash
APP=promptdj npm run dev           # http://localhost:5173/apps/promptdj/
```

## Porting your own Lyria RealTime app

Any app that uses `ai.live.music.connect()` from `@google/genai` in the browser
can run here: copy `shared/genaiProxy.ts` into it (or alias `@google/genai` to
it as `apps.config.mjs` does), build it, and serve it from this server (drop
the build into `app/static/apps/<name>/`). Server-side apps can open the same
`/api/live-ws` WebSocket and speak the protocol documented in
`app/lyria_compat.py`.

All apps are licensed under Apache 2.0 (see the license headers).
