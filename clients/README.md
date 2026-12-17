# Lyria RealTime clients

Drop-in replacements for the live music client in Google's Gen AI SDKs, which both SDKs removed in version 3.10. Each is a single file with the same API as the SDK, so an app switches by changing its import and pointing at your server. They don't depend on Google's SDKs (Python needs only `websockets`), so SDK updates can't break them, and your app can still use the latest SDK for other Gemini APIs.

| | File | Your server hosts it at | Replaces |
| :--- | :--- | :--- | :--- |
| JavaScript (browsers, Node.js 22+, Deno, Bun) | [`js/genai.js`](js/genai.js), types in [`js/genai.d.ts`](js/genai.d.ts) | `/sdk/genai.js`, `/sdk/genai.d.ts` | `import { GoogleGenAI } from '@google/genai'` |
| Python 3.9+ | [`python/lyria_rt.py`](python/lyria_rt.py) | `/sdk/lyria_rt.py` | `from google import genai` and `from google.genai import types` |

See [Step 2 of the README](../README.md#step-2-point-your-app-at-it) for usage. They implement `live.music.connect` with its sessions (`setWeightedPrompts`, `setMusicGenerationConfig`, `play`, `pause`, `stop`, `resetContext`, `close`; in Python also `receive`), the message types and the `Scale`, `MusicGenerationMode` and `LiveMusicPlaybackControl` enums. Nothing else from the SDKs is included.

Install the Python client with pip, or copy the file into your project:

```bash
pip install "lyria-rt @ git+https://github.com/magenta/self-hosted-lyria-rt-alternative#subdirectory=clients/python"
```
