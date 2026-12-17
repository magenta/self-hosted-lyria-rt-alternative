/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Drop-in replacement for the live music client of Google's Gen AI SDK
 * (`@google/genai`).
 *
 * Google shut down the Lyria RealTime API on December 15, 2026, and
 * `@google/genai` removed its live music client in version 3.10. This file
 * re-implements that client, with the same names and behavior, for a
 * self-hosted Lyria RealTime server
 * (https://github.com/magenta/self-hosted-lyria-rt-alternative). It is a single
 * file with no dependencies, so nothing upstream can change under it. It runs
 * in browsers, Node.js 22+, Deno and Bun.
 *
 * Change one import; the rest of your code stays the same:
 *
 *   import { GoogleGenAI } from 'https://YOUR-SERVER/sdk/genai.js';  // was: from '@google/genai'
 *
 *   const ai = new GoogleGenAI({ apiVersion: 'v1alpha' });
 *   const session = await ai.live.music.connect({
 *     model: 'models/lyria-realtime-exp',
 *     callbacks: { onmessage: (message) => play(message.serverContent?.audioChunks) },
 *   });
 *   await session.setWeightedPrompts({ weightedPrompts: [{ text: 'Minimal techno', weight: 1 }] });
 *   session.play();
 *
 * Which server it connects to: `httpOptions.baseUrl` if you pass it, else the
 * LYRIA_RT_BASE_URL environment variable (Node.js), else the server this file
 * was loaded from (when imported from https://YOUR-SERVER/sdk/genai.js), else
 * http://127.0.0.1:8080. Pass `apiKey` only if your server sets
 * APP_ACCESS_TOKEN.
 */

export const VERSION = '1.0.0';
const DEFAULT_BASE_URL = 'http://127.0.0.1:8080';
const DEFAULT_API_VERSION = 'v1alpha';

function enumOf(values) {
  return Object.freeze(Object.fromEntries(values.map((v) => [v, v])));
}

/** Musical scale (key) of the generated music. */
export const Scale = enumOf([
  'SCALE_UNSPECIFIED',
  'C_MAJOR_A_MINOR',
  'D_FLAT_MAJOR_B_FLAT_MINOR',
  'D_MAJOR_B_MINOR',
  'E_FLAT_MAJOR_C_MINOR',
  'E_MAJOR_D_FLAT_MINOR',
  'F_MAJOR_D_MINOR',
  'G_FLAT_MAJOR_E_FLAT_MINOR',
  'G_MAJOR_E_MINOR',
  'A_FLAT_MAJOR_F_MINOR',
  'A_MAJOR_G_FLAT_MINOR',
  'B_FLAT_MAJOR_G_MINOR',
  'B_MAJOR_A_FLAT_MINOR',
]);

/** What the model optimizes for. */
export const MusicGenerationMode = enumOf([
  'MUSIC_GENERATION_MODE_UNSPECIFIED',
  'QUALITY',
  'DIVERSITY',
  'VOCALIZATION',
]);

/** Playback signals: play, pause, stop and reset context. */
export const LiveMusicPlaybackControl = enumOf([
  'PLAYBACK_CONTROL_UNSPECIFIED',
  'PLAY',
  'PAUSE',
  'STOP',
  'RESET_CONTEXT',
]);

/** A message from the server: usually `serverContent.audioChunks`. */
export class LiveMusicServerMessage {
  /** The first audio chunk, if this message has audio. */
  get audioChunk() {
    const chunks = this.serverContent?.audioChunks;
    return chunks && chunks.length > 0 ? chunks[0] : undefined;
  }
}

/** `lyria-realtime-exp` -> `models/lyria-realtime-exp`, as the SDK does. */
function tModel(model) {
  if (!model || typeof model !== 'string') {
    throw new Error('model is required and must be a string');
  }
  if (model.includes('..') || model.includes('?') || model.includes('&')) {
    throw new Error('invalid model parameter');
  }
  return model.startsWith('models/') || model.startsWith('tunedModels/') ? model : `models/${model}`;
}

function envBaseUrl() {
  try {
    return globalThis.process?.env?.LYRIA_RT_BASE_URL || undefined;
  } catch {
    return undefined;
  }
}

/** The server this file was loaded from, if it came over HTTP(S). */
function moduleOrigin() {
  try {
    const url = new URL(import.meta.url);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

function musicUrl(baseUrl, apiVersion, apiKey) {
  const url = new URL(baseUrl.includes('://') ? baseUrl : `http://${baseUrl}`);
  url.protocol = url.protocol === 'http:' || url.protocol === 'ws:' ? 'ws:' : 'wss:';
  url.pathname =
    url.pathname.replace(/\/+$/, '') +
    `/ws/google.ai.generativelanguage.${apiVersion}.GenerativeService.BidiGenerateMusic`;
  url.search = apiKey ? `?key=${encodeURIComponent(apiKey)}` : '';
  url.hash = '';
  return url.toString();
}

async function messageText(data) {
  if (typeof data === 'string') return data;
  if (typeof Blob !== 'undefined' && data instanceof Blob) return await data.text();
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) return new TextDecoder().decode(data);
  return String(data);
}

/** A live music session, as returned by `ai.live.music.connect`. */
export class LiveMusicSession {
  constructor(conn, apiClient) {
    this.conn = conn;
    this.apiClient = apiClient;
  }

  /**
   * Steers the music with weighted text prompts.
   * @param {{weightedPrompts: Array<{text: string, weight: number}>}} params
   */
  async setWeightedPrompts(params) {
    if (!params?.weightedPrompts || Object.keys(params.weightedPrompts).length === 0) {
      throw new Error('Weighted prompts must be set and contain at least one entry.');
    }
    this.conn.send(JSON.stringify({ clientContent: { weightedPrompts: params.weightedPrompts } }));
  }

  /**
   * Updates the generation settings; an empty config resets them.
   * @param {{musicGenerationConfig?: object}} params
   */
  async setMusicGenerationConfig(params) {
    const musicGenerationConfig = params?.musicGenerationConfig ?? {};
    this.conn.send(JSON.stringify({ musicGenerationConfig }));
  }

  sendPlaybackControl(playbackControl) {
    this.conn.send(JSON.stringify({ playbackControl }));
  }

  /** Starts or resumes the music. */
  play() {
    this.sendPlaybackControl(LiveMusicPlaybackControl.PLAY);
  }

  /** Pauses the music; `play` resumes it. */
  pause() {
    this.sendPlaybackControl(LiveMusicPlaybackControl.PAUSE);
  }

  /** Stops the music and resets its context, keeping prompts and config. */
  stop() {
    this.sendPlaybackControl(LiveMusicPlaybackControl.STOP);
  }

  /** Resets the context without stopping, keeping prompts and config. */
  resetContext() {
    this.sendPlaybackControl(LiveMusicPlaybackControl.RESET_CONTEXT);
  }

  /** Closes the connection. */
  close() {
    // You asked to close: a connection that drops while closing isn't an error
    // (`callbacks.onclose` still reports how it ended).
    this.conn.onerror = null;
    this.conn.close();
  }
}

/** `ai.live.music`. */
export class LiveMusic {
  constructor(apiClient) {
    this.apiClient = apiClient;
  }

  /**
   * Opens a live music session.
   *
   * `models/lyria-realtime-exp` plays your server's default model; ask for
   * e.g. `models/mrt2_small` or `models/mrt2_base` to pick one. Messages
   * arrive in `callbacks.onmessage`, starting with `setupComplete`.
   */
  async connect(params) {
    const client = this.apiClient;
    const WebSocketImpl = client.WebSocket;
    if (!WebSocketImpl) {
      throw new Error(
        'No WebSocket available. Use a browser, Node.js 22+, Deno or Bun, ' +
          'or pass one: new GoogleGenAI({ WebSocket }).',
      );
    }
    const model = tModel(params?.model);
    const callbacks = params?.callbacks ?? {};
    const baseUrl = client.getBaseUrl();
    const ws = new WebSocketImpl(musicUrl(baseUrl, client.getApiVersion(), client.getApiKey()));

    await new Promise((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = (event) => {
        callbacks.onerror?.(event);
        reject(new Error(`Could not connect to the Lyria RealTime server at ${baseUrl}`));
      };
      ws.onclose = (event) => {
        callbacks.onclose?.(event);
        const why = event.reason ? `: ${event.reason}` : '';
        reject(new Error(`The server at ${baseUrl} closed the connection (${event.code}${why})`));
      };
    });

    // Deliver messages in order, even when they arrive as Blobs.
    let delivered = Promise.resolve();
    ws.onmessage = (event) => {
      delivered = delivered.then(async () => {
        let data;
        try {
          data = JSON.parse(await messageText(event.data));
        } catch (error) {
          callbacks.onerror?.(error);
          return;
        }
        callbacks.onmessage?.(Object.assign(new LiveMusicServerMessage(), data));
      });
    };
    ws.onerror = (event) => callbacks.onerror?.(event);
    ws.onclose = (event) => callbacks.onclose?.(event);

    ws.send(JSON.stringify({ setup: { model } }));
    return new LiveMusicSession(ws, client);
  }
}

/** `ai.live`: only `music` is available. */
class Live {
  constructor(apiClient) {
    this.music = new LiveMusic(apiClient);
  }

  async connect() {
    throw new Error('This client only implements live music: use ai.live.music.connect(...).');
  }
}

/**
 * Drop-in for `GoogleGenAI` from `@google/genai`, with live music
 * (`ai.live.music`).
 *
 * Options: `apiKey` (your server's APP_ACCESS_TOKEN, if it sets one),
 * `apiVersion`, `httpOptions.baseUrl` (your server) and `WebSocket` (a
 * WebSocket class, for runtimes without a global one). The SDK's other
 * options are accepted and ignored.
 */
export class GoogleGenAI {
  constructor(options = {}) {
    this.apiKey = options.apiKey;
    this.vertexai = false;
    this.httpOptions = { ...(options.httpOptions ?? {}) };
    this.apiVersion = options.apiVersion ?? this.httpOptions.apiVersion ?? DEFAULT_API_VERSION;
    this.WebSocket = options.WebSocket ?? globalThis.WebSocket;
    this.live = new Live(this);
  }

  getBaseUrl() {
    return this.httpOptions.baseUrl ?? envBaseUrl() ?? moduleOrigin() ?? DEFAULT_BASE_URL;
  }

  getApiVersion() {
    return this.apiVersion;
  }

  getApiKey() {
    return this.apiKey;
  }

  isVertexAI() {
    return false;
  }
}

// The SDK's other APIs say clearly that they're not here.
for (const name of ['models', 'chats', 'files', 'caches', 'batches', 'operations', 'tunings', 'authTokens']) {
  Object.defineProperty(GoogleGenAI.prototype, name, {
    get() {
      throw new Error(
        `ai.${name} is not available: this client only implements live music ` +
          '(ai.live.music). Keep using @google/genai for everything else.',
      );
    },
  });
}
