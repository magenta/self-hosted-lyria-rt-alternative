# Lyria RealTime demo apps (on Magenta RealTime 2)

The original Lyria RealTime demo apps from Google AI Studio, running unchanged
against this self-hosted Magenta RealTime 2 server instead of the retired
Lyria RealTime API:

| App | Path | What it is |
| :--- | :--- | :--- |
| PromptDJ | `/apps/promptdj/` | Text prompts with weight sliders, plus temperature / guidance / top-k settings |
| Prompt DJ Kaoss | `/apps/prompt-dj-kaoss/` | Kaoss-pad style XY surface blending four prompts |
| Lyria Snake | `/apps/lyria-snake/` | Snake game that steers the music as you eat genres |

PromptDJ MIDI (`/apps/promptdj-midi/`) is a plain-JavaScript re-creation of the
Lyria app with no build step; its source lives directly in
`app/static/apps/promptdj-midi/`. Every app has the same bar in the bottom-left
corner to jump between apps and pick the MRT2 model, and `/` lists them all.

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

Apps built on the official Gemini SDK need no shim: the server also speaks the
Gemini API's own Lyria RealTime protocol, so pointing the SDK's base URL at it
is enough (see "Moving your own Lyria RealTime app" in the main README).

Browser apps exported from AI Studio use `genaiProxy.ts` instead: build them
and serve them from this server (drop the build into `app/static/apps/<name>/`),
or alias `@google/genai` to `shared/genaiProxy.ts` as `apps.config.mjs` does.

All apps are licensed under Apache 2.0 (see the license headers).
