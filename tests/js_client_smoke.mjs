// Exercises clients/js/genai.js against a running server and prints a JSON
// summary. Used by tests/test_clients.py, and by hand against a deployment:
//
//   node tests/js_client_smoke.mjs --url http://127.0.0.1:8080 [--seconds 3]
//       [--model models/mrt2_base] [--key APP_ACCESS_TOKEN] [--module path/to/genai.js]
//
// Needs Node.js 22+ (global WebSocket). The code below is what an app written
// for @google/genai's Lyria RealTime client does; only the import differs.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : fallback;
};
const here = path.dirname(fileURLToPath(import.meta.url));
const modulePath = arg('module', path.join(here, '..', 'clients', 'js', 'genai.js'));
const { GoogleGenAI, LiveMusicServerMessage, MusicGenerationMode, Scale } = await import(
  pathToFileURL(path.resolve(modulePath)).href
);

const seconds = Number(arg('seconds', '3'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const result = { errors: [] };

const ai = new GoogleGenAI({
  apiKey: arg('key'),
  apiVersion: 'v1alpha',
  httpOptions: { baseUrl: arg('url', 'http://127.0.0.1:8080') },
});
result.baseUrl = ai.getBaseUrl();

let audioBytes = 0;
let tPlay = 0;
result.audioChunks = 0;
const session = await ai.live.music.connect({
  model: arg('model', 'models/lyria-realtime-exp'),
  callbacks: {
    onmessage: (message) => {
      if (!(message instanceof LiveMusicServerMessage)) result.errors.push('not a LiveMusicServerMessage');
      if (message.setupComplete) result.setupComplete = true;
      const chunk = message.audioChunk;
      if (chunk) {
        result.audioChunks += 1;
        audioBytes += Buffer.from(chunk.data, 'base64').length;
        result.mime = chunk.mimeType;
        result.firstAudioMs ??= Date.now() - tPlay;
      }
    },
    onerror: (e) => result.errors.push(String(e?.message ?? e?.type ?? e)),
    onclose: (e) => {
      result.closed = { code: e.code, reason: e.reason };
    },
  },
});
await session.setWeightedPrompts({
  weightedPrompts: [
    { text: 'Minimal techno', weight: 1.0 },
    { text: 'Lush strings', weight: 0.5 },
  ],
});
await session.setMusicGenerationConfig({
  musicGenerationConfig: {
    temperature: 1.1,
    topK: 40,
    scale: Scale.D_MAJOR_B_MINOR,
    musicGenerationMode: MusicGenerationMode.QUALITY,
  },
});
tPlay = Date.now();
session.play();
const deadline = Date.now() + seconds * 1000 + 15000;
while (audioBytes < seconds * 48000 * 4 && Date.now() < deadline) await sleep(50);
session.pause();
result.audioSeconds = Math.round((audioBytes / (48000 * 4)) * 100) / 100;

try {
  await session.setWeightedPrompts({ weightedPrompts: [] });
} catch (e) {
  result.emptyPromptsRejected = /at least one/.test(e.message);
}
try {
  void ai.models;
} catch (e) {
  result.otherApisExplained = /only implements live music/.test(e.message);
}
session.close();
await sleep(300);

// Unknown model: like the SDK, connect() resolves and the server then closes.
const closed = await new Promise((resolve) => {
  ai.live.music
    .connect({ model: 'models/not-a-model', callbacks: { onmessage: () => {}, onclose: resolve } })
    .catch((e) => resolve({ code: -1, reason: e.message }));
});
result.badModelClose = closed.code;

console.log(JSON.stringify(result));
process.exit(0);
