/**
 * @license
 * Copyright 2026 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

// Types for genai.js: the live music part of @google/genai's API, same names.

export declare const VERSION: string;

export declare const Scale: {
  readonly SCALE_UNSPECIFIED: 'SCALE_UNSPECIFIED';
  readonly C_MAJOR_A_MINOR: 'C_MAJOR_A_MINOR';
  readonly D_FLAT_MAJOR_B_FLAT_MINOR: 'D_FLAT_MAJOR_B_FLAT_MINOR';
  readonly D_MAJOR_B_MINOR: 'D_MAJOR_B_MINOR';
  readonly E_FLAT_MAJOR_C_MINOR: 'E_FLAT_MAJOR_C_MINOR';
  readonly E_MAJOR_D_FLAT_MINOR: 'E_MAJOR_D_FLAT_MINOR';
  readonly F_MAJOR_D_MINOR: 'F_MAJOR_D_MINOR';
  readonly G_FLAT_MAJOR_E_FLAT_MINOR: 'G_FLAT_MAJOR_E_FLAT_MINOR';
  readonly G_MAJOR_E_MINOR: 'G_MAJOR_E_MINOR';
  readonly A_FLAT_MAJOR_F_MINOR: 'A_FLAT_MAJOR_F_MINOR';
  readonly A_MAJOR_G_FLAT_MINOR: 'A_MAJOR_G_FLAT_MINOR';
  readonly B_FLAT_MAJOR_G_MINOR: 'B_FLAT_MAJOR_G_MINOR';
  readonly B_MAJOR_A_FLAT_MINOR: 'B_MAJOR_A_FLAT_MINOR';
};
export type Scale = (typeof Scale)[keyof typeof Scale];

export declare const MusicGenerationMode: {
  readonly MUSIC_GENERATION_MODE_UNSPECIFIED: 'MUSIC_GENERATION_MODE_UNSPECIFIED';
  readonly QUALITY: 'QUALITY';
  readonly DIVERSITY: 'DIVERSITY';
  readonly VOCALIZATION: 'VOCALIZATION';
};
export type MusicGenerationMode = (typeof MusicGenerationMode)[keyof typeof MusicGenerationMode];

export declare const LiveMusicPlaybackControl: {
  readonly PLAYBACK_CONTROL_UNSPECIFIED: 'PLAYBACK_CONTROL_UNSPECIFIED';
  readonly PLAY: 'PLAY';
  readonly PAUSE: 'PAUSE';
  readonly STOP: 'STOP';
  readonly RESET_CONTEXT: 'RESET_CONTEXT';
};
export type LiveMusicPlaybackControl =
  (typeof LiveMusicPlaybackControl)[keyof typeof LiveMusicPlaybackControl];

/** A text prompt and its weight; weights are relative to each other. */
export interface WeightedPrompt {
  text?: string;
  weight?: number;
}

/** Music generation settings. */
export interface LiveMusicGenerationConfig {
  temperature?: number;
  topK?: number;
  seed?: number;
  guidance?: number;
  bpm?: number;
  density?: number;
  brightness?: number;
  scale?: Scale;
  muteBass?: boolean;
  muteDrums?: boolean;
  onlyBassAndDrums?: boolean;
  musicGenerationMode?: MusicGenerationMode;
}

export interface LiveMusicClientContent {
  weightedPrompts?: WeightedPrompt[];
}

export interface LiveMusicSourceMetadata {
  clientContent?: LiveMusicClientContent;
  musicGenerationConfig?: LiveMusicGenerationConfig;
}

/** Audio from the server: `data` is base64 PCM (48 kHz, stereo, 16-bit). */
export interface AudioChunk {
  data?: string;
  mimeType?: string;
  sourceMetadata?: LiveMusicSourceMetadata;
}

/** Inline media, as in @google/genai. */
export interface Blob {
  data?: string;
  mimeType?: string;
  displayName?: string;
}

export interface LiveMusicServerContent {
  audioChunks?: AudioChunk[];
}

export interface LiveMusicServerSetupComplete {}

export interface LiveMusicFilteredPrompt {
  text?: string;
  filteredReason?: string;
}

/** A message from the server: usually `serverContent.audioChunks`. */
export declare class LiveMusicServerMessage {
  setupComplete?: LiveMusicServerSetupComplete;
  serverContent?: LiveMusicServerContent;
  filteredPrompt?: LiveMusicFilteredPrompt;
  /** The first audio chunk, if this message has audio. */
  get audioChunk(): AudioChunk | undefined;
}

export interface LiveMusicCallbacks {
  onmessage: (e: LiveMusicServerMessage) => void;
  onerror?: ((e: ErrorEvent) => void) | null;
  onclose?: ((e: CloseEvent) => void) | null;
}

export interface LiveMusicConnectParameters {
  /** `models/lyria-realtime-exp` (server default), `models/mrt2_small` or `models/mrt2_base`. */
  model: string;
  callbacks: LiveMusicCallbacks;
}

export interface LiveMusicSetWeightedPromptsParameters {
  weightedPrompts: WeightedPrompt[];
}

export interface LiveMusicSetConfigParameters {
  musicGenerationConfig: LiveMusicGenerationConfig;
}

/** A live music session, as returned by `ai.live.music.connect`. */
export declare class LiveMusicSession {
  readonly conn: WebSocket;
  setWeightedPrompts(params: LiveMusicSetWeightedPromptsParameters): Promise<void>;
  setMusicGenerationConfig(params: LiveMusicSetConfigParameters): Promise<void>;
  sendPlaybackControl(playbackControl: LiveMusicPlaybackControl): void;
  play(): void;
  pause(): void;
  stop(): void;
  resetContext(): void;
  close(): void;
}

export declare class LiveMusic {
  connect(params: LiveMusicConnectParameters): Promise<LiveMusicSession>;
}

export interface HttpOptions {
  /** Your server, e.g. https://YOUR-SERVER. */
  baseUrl?: string;
  apiVersion?: string;
  headers?: Record<string, string>;
  timeout?: number;
}

export interface GoogleGenAIOptions {
  /** Your server's APP_ACCESS_TOKEN, if it sets one. */
  apiKey?: string;
  apiVersion?: string;
  httpOptions?: HttpOptions;
  vertexai?: boolean;
  project?: string;
  location?: string;
  /** A WebSocket class, for runtimes without a global WebSocket. */
  WebSocket?: new (url: string) => WebSocket;
}

/** Drop-in for `GoogleGenAI` from `@google/genai`, with live music (`ai.live.music`). */
export declare class GoogleGenAI {
  constructor(options?: GoogleGenAIOptions);
  readonly live: {readonly music: LiveMusic};
  getBaseUrl(): string;
  getApiVersion(): string;
  getApiKey(): string | undefined;
  isVertexAI(): boolean;
}
