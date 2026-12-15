
/**
 * @fileoverview Control real time music with a Kaoss Pad-style interface
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { css, html, LitElement, svg, CSSResultGroup } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';
import { styleMap } from 'lit/directives/style-map.js';
import { classMap } from 'lit/directives/class-map.js';

import { GoogleGenAI, type LiveMusicSession, type LiveMusicServerMessage } from '@google/genai';
import { decode, decodeAudioData } from './utils'

// Corrected API Key usage
// Fix: Using GoogleGenAI instead of GoogleGenerativeAI
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, apiVersion: 'v1alpha' });
const model = 'lyria-realtime-exp';


interface Prompt {
  readonly promptId: string;
  text: string;
  weight: number;
  color: string;
}

type PlaybackState = 'stopped' | 'playing' | 'loading' | 'paused';

/**
 * Throttles a callback to be called at most once per `delay` milliseconds.
 * Also returns the result of the last "fresh" call...
 */
function throttle<T extends (...args: Parameters<T>) => ReturnType<T>>(
  func: T,
  delay: number,
): (...args: Parameters<T>) => ReturnType<T> {
  let lastCall = -Infinity;
  let lastResult: ReturnType<T>;
  return (...args: Parameters<T>) => {
    const now = Date.now();
    const timeSinceLastCall = now - lastCall;
    if (timeSinceLastCall >= delay) {
      lastResult = func(...args);
      lastCall = now;
    }
    return lastResult;
  };
}

const DEFAULT_PROMPTS = [
  { color: '#ff25f6', text: 'Drum and Bass' },
  { color: '#d8ff3e', text: 'Punchy Kick' },
  { color: '#5200ff', text: 'Chillwave' },
  { color: '#3dffab', text: 'Chiptune' },
  { color: '#ffdd28', text: 'Dubstep' },
  { color: '#9900ff', text: 'Lush Strings' },
  { color: '#2af6de', text: 'Post Punk' },
  { color: '#ffdd28', text: 'Shoegaze' },
  { color: '#2af6de', text: 'Funk' },
  { color: '#9900ff', text: 'Bossa Nova' },
  { color: '#d8ff3e', text: 'Sparkling Arpeggios' },
  { color: '#d9b2ff', text: 'Staccato Rhythms' },
  { color: '#ff25f6', text: 'K Pop' },
  { color: '#d8ff3e', text: 'Neo Soul' },
  { color: '#5200ff', text: 'Trip Hop' },
  { color: '#d9b2ff', text: 'Thrash' },
];

// Toast Message component (unchanged)
// -----------------------------------------------------------------------------
@customElement('toast-message')
class ToastMessage extends LitElement {
  static override styles = css`
    .toast {
      line-height: 1.6;
      position: fixed;
      top: 20px;
      left: 50%;
      transform: translateX(-50%);
      background-color: #000;
      color: white;
      padding: 15px;
      border-radius: 5px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 15px;
      min-width: 200px;
      max-width: 80vw;
      transition: transform 0.5s cubic-bezier(0.19, 1, 0.22, 1);
      z-index: 1000;
    }
    button {
      border-radius: 100px;
      aspect-ratio: 1;
      border: none;
      color: #000;
      background-color: #fff;
      cursor: pointer;
    }
    .toast:not(.showing) {
      transition-duration: 1s;
      transform: translate(-50%, -200%);
    }
  `;

  @property({ type: String }) message = '';
  @property({ type: Boolean }) showing = false;

  override render() {
    return html`<div class=${classMap({ showing: this.showing, toast: true })}>
      <div class="message">${this.message}</div>
      <button @click=${this.hide}>✕</button>
    </div>`;
  }

  show(message: string) {
    this.showing = true;
    this.message = message;
  }

  hide() {
    this.showing = false;
  }
}


// KaossPad component
// -----------------------------------------------------------------------------
@customElement('kaoss-pad')
class KaossPad extends LitElement {
  static override styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
      position: relative;
      cursor: crosshair;
      background-color: rgba(250,250,250,0.1);
      border-radius: 10px;
      box-shadow: inset 0 0 10px rgba(0,0,0,0.2);
      touch-action: none; /* Prevent scrolling on touch devices */
    }
    .interaction-area {
      width: 100%;
      height: 100%;
      display: block; 
      position: relative; 
    }
    #puck {
      position: absolute;
      width: 24px; 
      height: 24px;
      background-color: rgba(255, 255, 255, 0.95); /* Default puck color */
      border-radius: 50%;
      border: 2px solid rgba(0,0,0,0.7);
      transform: translate(-50%, -50%); 
      pointer-events: none;
      box-shadow: 0 0 12px rgba(255,255,255,0.8);
      /* transition: background-color 0.05s; Removed for smoother animation pulse */
    }
  `;

  @property({ type: Array }) prompts: Prompt[] = []; 

  @state() private puckPosition = { x: 0.5, y: 0.5 }; 
  @state() private isPulsing = false;

  private isDragging = false;
  private pulseStartTime = 0;
  private pulseTimeoutId: number | undefined;
  private pulseAnimationId: number | undefined;
  private currentPuckBaseColor: string = 'rgba(255, 255, 255, 0.95)'; // Initialize with default puck color

  // Bind this for requestAnimationFrame
  private readonly animatePulseBound = this.animatePulse.bind(this);


  override firstUpdated() {
    this.updateWeights(this.puckPosition.x, this.puckPosition.y, true);
  }
  
  public resetPuckAndDispatch() {
    this.puckPosition = { x: 0.5, y: 0.5 };
    this.updateWeights(this.puckPosition.x, this.puckPosition.y, true);
    this.requestUpdate(); 
  }

  private handlePointerDown(e: PointerEvent) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    this.isDragging = true;
    document.body.classList.add('dragging');
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.updatePuckPosition(e);
  }

  private handlePointerMove(e: PointerEvent) {
    if (!this.isDragging) return;
    this.updatePuckPosition(e);
  }

  private handlePointerUp(e: PointerEvent) {
    if (!this.isDragging) return;
    this.isDragging = false;
    document.body.classList.remove('dragging');
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  }
  
  private updatePuckPosition(e: PointerEvent) {
    const rect = this.getBoundingClientRect(); 
    if (rect.width === 0 || rect.height === 0) {
        console.warn("KaossPad dimensions are zero.", rect);
        return; 
    }
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    this.puckPosition = { x, y };
    this.updateWeights(x, y); 
  }

  private updateWeights(x: number, y: number, isInitial: boolean = false) {
    if (!this.prompts || this.prompts.length !== 4) return;

    const weights = [
      (1 - x) * (1 - y), 
      x * (1 - y),       
      (1 - x) * y,       
      x * y,             
    ];

    const updatedPrompts = this.prompts.map((prompt, index) => ({
      ...prompt,
      weight: weights[index] * 2, 
    }));
    
    const eventName = isInitial ? 'kaoss-initial-prompts-update' : 'kaoss-prompts-update';

    this.dispatchEvent(new CustomEvent<Prompt[]>(eventName, {
      detail: updatedPrompts,
      bubbles: true,
      composed: true,
    }));
  }
  
  public updatePuckStyle(cssProperties: Partial<CSSStyleDeclaration>) {
    const puckEl = this.shadowRoot?.getElementById('puck');
    if (puckEl) {
      if (cssProperties.backgroundColor && typeof cssProperties.backgroundColor === 'string') {
        this.currentPuckBaseColor = cssProperties.backgroundColor;
      }
      // Only apply directly if not currently pulsing
      if (!this.isPulsing) {
        Object.assign(puckEl.style, cssProperties);
      }
    }
  }

  private parseRgba(rgbaString: string): { r: number; g: number; b: number; a: number } | null {
    if (!rgbaString) return null;
    const match = rgbaString.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (match) {
      return {
        r: parseInt(match[1], 10),
        g: parseInt(match[2], 10),
        b: parseInt(match[3], 10),
        a: match[4] !== undefined ? parseFloat(match[4]) : 1,
      };
    }
    return null;
  }

  public triggerPuckPulse() {
    if (this.pulseTimeoutId) clearTimeout(this.pulseTimeoutId);
    if (this.pulseAnimationId) cancelAnimationFrame(this.pulseAnimationId);

    this.isPulsing = true;
    this.pulseStartTime = performance.now();
    
    this.pulseAnimationId = requestAnimationFrame(this.animatePulseBound);
    this.pulseTimeoutId = window.setTimeout(() => this.stopPuckPulse(), 4000);
  }

  private animatePulse() {
    if (!this.isPulsing) return;

    const puckEl = this.shadowRoot?.getElementById('puck');
    if (!puckEl) return;

    const elapsedTime = performance.now() - this.pulseStartTime;
    
    // Pulse factor: 0 (base) -> 1 (white) -> 0 (base) twice over 2000ms (Period of one cycle is 1000ms)
    // (1 - cos( (elapsedTime / PeriodOfOneCycle) * 2 * PI) ) / 2
    // Here, we want two cycles in 2000ms, so (elapsedTime / 2000) should go from 0 to 2.
    // So, (elapsedTime / 2000) * 4 * PI makes the cosine argument go from 0 to 4*PI in 2000ms.
    const pulseFactor = (1 - Math.cos((elapsedTime / 2000) * 4 * Math.PI)) / 2;


    const baseColorParts = this.parseRgba(this.currentPuckBaseColor);
    // Ensure alpha from baseColorParts is used, or default to 0.95 if parsing fails
    const targetAlpha = baseColorParts ? baseColorParts.a : 0.95; 
    const white = { r: 255, g: 255, b: 255 };


    if (baseColorParts) {
      const r = Math.round(baseColorParts.r + (white.r - baseColorParts.r) * pulseFactor);
      const g = Math.round(baseColorParts.g + (white.g - baseColorParts.g) * pulseFactor);
      const b = Math.round(baseColorParts.b + (white.b - baseColorParts.b) * pulseFactor);
      puckEl.style.backgroundColor = `rgba(${r}, ${g}, ${b}, ${targetAlpha})`;
    } else {
      // Fallback if base color parsing fails - pulse between a dark white and full white
      const intensity = Math.round(200 + 55 * pulseFactor); 
      puckEl.style.backgroundColor = `rgba(${intensity}, ${intensity}, ${intensity}, ${targetAlpha})`;
    }

    this.pulseAnimationId = requestAnimationFrame(this.animatePulseBound);
  }

  private stopPuckPulse() {
    this.isPulsing = false;
    if (this.pulseAnimationId) cancelAnimationFrame(this.pulseAnimationId);
    this.pulseAnimationId = undefined;
    // No need to clear timeout here as it would have already fired to call this,
    // but good practice if stopPuckPulse could be called from elsewhere too.
    if (this.pulseTimeoutId) clearTimeout(this.pulseTimeoutId);
    this.pulseTimeoutId = undefined;

    const puckEl = this.shadowRoot?.getElementById('puck');
    if (puckEl) {
      puckEl.style.backgroundColor = this.currentPuckBaseColor;
    }
  }


  override render() {
    const puckStyle = styleMap({
      left: `${this.puckPosition.x * 100}%`,
      top: `${this.puckPosition.y * 100}%`,
    });

    return html`
      <div 
        class="interaction-area"
        @pointerdown=${this.handlePointerDown}
        @pointermove=${this.handlePointerMove}
        @pointerup=${this.handlePointerUp}
      >
        <div id="puck" style=${puckStyle}></div>
      </div>
    `;
  }
}


// Base class for icon buttons (PlayPauseButton dependency)
class IconButton extends LitElement {
  static override styles = css`
    :host {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }
    :host(:hover) svg {
      transform: scale(1.2);
    }
    svg {
      width: 100%;
      height: 100%;
      transition: transform 0.5s cubic-bezier(0.25, 1.56, 0.32, 0.99);
    }
    .hitbox {
      pointer-events: all;
      position: absolute;
      width: 65%;
      aspect-ratio: 1;
      top: 9%;
      border-radius: 50%;
      cursor: pointer;
    }
  ` as CSSResultGroup;

  protected renderIcon() {
    return svg``; 
  }

  private renderSVG() {
    return html` <svg
      width="140"
      height="140"
      viewBox="0 -10 140 150"
      fill="none"
      xmlns="http://www.w3.org/2000/svg">
      <rect
        x="22"
        y="6"
        width="96"
        height="96"
        rx="48"
        fill="black"
        fill-opacity="0.05" />
      <rect
        x="23.5"
        y="7.5"
        width="93"
        height="93"
        rx="46.5"
        stroke="black"
        stroke-opacity="0.3"
        stroke-width="3" />
      <g filter="url(#filter0_ddi_1048_7373)">
        <rect
          x="25"
          y="9"
          width="90"
          height="90"
          rx="45"
          fill="white"
          fill-opacity="0.05"
          shape-rendering="crispEdges" />
      </g>
      ${this.renderIcon()}
      <defs>
        <filter
          id="filter0_ddi_1048_7373"
          x="0"
          y="0"
          width="140"
          height="140"
          filterUnits="userSpaceOnUse"
          color-interpolation-filters="sRGB">
          <feFlood flood-opacity="0" result="BackgroundImageFix" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="2" />
          <feGaussianBlur stdDeviation="4" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
          <feBlend
            mode="normal"
            in2="BackgroundImageFix"
            result="effect1_dropShadow_1048_7373" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="16" />
          <feGaussianBlur stdDeviation="12.5" />
          <feComposite in2="hardAlpha" operator="out" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.25 0" />
          <feBlend
            mode="normal"
            in2="effect1_dropShadow_1048_7373"
            result="effect2_dropShadow_1048_7373" />
          <feBlend
            mode="normal"
            in="SourceGraphic"
            in2="effect2_dropShadow_1048_7373"
            result="shape" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha" />
          <feOffset dy="3" />
          <feGaussianBlur stdDeviation="1.5" />
          <feComposite in2="hardAlpha" operator="arithmetic" k2="-1" k3="1" />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.05 0" />
          <feBlend
            mode="normal"
            in2="shape"
            result="effect3_innerShadow_1048_7373" />
        </filter>
      </defs>
    </svg>`;
  }

  override render() {
    return html`${this.renderSVG()}<div class="hitbox"></div>`;
  }
}

// PlayPauseButton (unchanged)
// -----------------------------------------------------------------------------
@customElement('play-pause-button')
export class PlayPauseButton extends IconButton {
  @property({ type: String }) playbackState: PlaybackState = 'stopped';

  static override styles = [
    IconButton.styles,
    css`
      .loader {
        stroke: #ffffff;
        stroke-width: 3;
        stroke-linecap: round;
        animation: spin linear 1s infinite;
        transform-origin: center;
        transform-box: fill-box;
      }
      @keyframes spin {
        from { transform: rotate(0deg); }
        to { transform: rotate(359deg); }
      }
    `
  ]

  private renderPause() {
    return svg`<path
      d="M75.0037 69V39H83.7537V69H75.0037ZM56.2537 69V39H65.0037V69H56.2537Z"
      fill="#FEFEFE"
    />`;
  }

  private renderPlay() {
    return svg`<path d="M60 71.5V36.5L87.5 54L60 71.5Z" fill="#FEFEFE" />`;
  }

  private renderLoading() {
    return svg`<path shape-rendering="crispEdges" class="loader" d="M70,74.2L70,74.2c-10.7,0-19.5-8.7-19.5-19.5l0,0c0-10.7,8.7-19.5,19.5-19.5
            l0,0c10.7,0,19.5,8.7,19.5,19.5l0,0"/>`;
  }

  override renderIcon() {
    if (this.playbackState === 'playing') {
      return this.renderPause();
    } else if (this.playbackState === 'loading') {
      return this.renderLoading();
    } else {
      return this.renderPlay();
    }
  }
}


/** Simple class for getting the current level from our audio element. */
class AudioAnalyser {
  readonly node: AnalyserNode;
  private readonly freqData: Uint8Array;
  constructor(context: AudioContext) {
    this.node = context.createAnalyser();
    this.node.fftSize = 32; 
    this.node.smoothingTimeConstant = 0.3; 
    this.freqData = new Uint8Array(this.node.frequencyBinCount);
  }
  getCurrentLevel() {
    this.node.getByteFrequencyData(this.freqData);
    const avg = this.freqData.reduce((a, b) => a + b, 0) / this.freqData.length;
    return avg / 255; 
  }
}


/** The main application component, now using Kaoss Pad. */
@customElement('prompt-dj-kaoss')
class PromptDjKaoss extends LitElement {
  static override styles = css`
    :host {
      height: 100%;
      width: 100%;
      display: flex;
      flex-direction: column;
      justify-content: center; 
      align-items: center; 
      box-sizing: border-box;
      position: relative;
      overflow: hidden;
      padding: 20px; 
    }
    #background {
      will-change: background-image;
      position: absolute;
      top:0; left:0; right:0; bottom:0;
      height: 100%;
      width: 100%;
      z-index: -1;
      background: #111; 
      transition: background-image 0.1s linear; 
    }
    #kaoss-pad-wrapper {
      position: relative;
      padding: 40px 60px; /* Space for inputs around the pad */
      box-sizing: border-box;
      display: flex;
      justify-content: center;
      align-items: center;
      margin-bottom: 2vmin; /* Space before play button */
    }
    #kaoss-pad-container {
      width: 70vmin; 
      height: 50vmin; 
      max-width: 700px; 
      max-height: 500px; 
      display: flex; 
      border-radius: 10px; 
      box-shadow: 0 10px 30px rgba(0,0,0,0.3); 
    }
    kaoss-pad {
      flex-grow: 1; 
    }
    .prompt-input {
      position: absolute;
      width: 140px; 
      font-family: inherit;
      border: 1px solid; /* Color set by style attribute */
      border-radius: 6px;
      padding: 8px 10px;
      font-size: calc(0.8vmin + 7px);
      text-align: center;
      box-sizing: border-box;
      outline: none;
      transition: box-shadow 0.2s, border-color 0.2s, background-color 0.2s, color 0.2s;
      z-index: 5;
      -webkit-font-smoothing: antialiased;
      font-weight: 500;
    }
    .prompt-input:focus {
      border-color: var(--focus-color, #fff);
      box-shadow: 0 0 8px var(--focus-color, #fff);
    }
    .prompt-input.top-left { top: 0px; left: 0px; }
    .prompt-input.top-right { top: 0px; right: 0px; }
    .prompt-input.bottom-left { bottom: 0px; left: 0px; }
    .prompt-input.bottom-right { bottom: 0px; right: 0px; }

    play-pause-button {
      width: 15vmin;
      max-width: 100px; 
      min-width: 70px; 
    }
    #buttons { 
      position: absolute;
      top: 20px; 
      left: 20px; 
      padding: 5px;
      display: flex;
      gap: 10px;
      z-index: 10; 
    }
    button.control-button { 
      font-family: inherit;
      font-weight: 500;
      cursor: pointer;
      color: #fff;
      background: rgba(255,255,255,0.1); 
      border: 1px solid rgba(255,255,255,0.3);
      border-radius: 6px; 
      user-select: none;
      padding: 8px 15px; 
      transition: background-color 0.2s, color 0.2s, transform 0.1s;
      -webkit-font-smoothing: antialiased;
    }
    button.control-button:hover {
      background: rgba(255,255,255,0.2);
      border-color: rgba(255,255,255,0.5);
    }
    button.control-button:active {
        transform: scale(0.95);
    }
  `;

  private prompts: Map<string, Prompt>;
  private audioAnalyser: AudioAnalyser;

  @state() private playbackState: PlaybackState = 'stopped';
  @state() private kaossPromptsArray: Prompt[] = [];

  private session!: LiveMusicSession; 
  private audioContext = new AudioContext({ sampleRate: 48000 });
  private outputNode: GainNode = this.audioContext.createGain();
  private nextStartTime = 0;
  private readonly bufferTime = 1.5; 

  @state() private audioLevel = 0; 
  
  @property({ type: Object })
  private filteredPrompts = new Set<string>();

  private audioLevelRafId: number | null = null;
  private connectionError = true;

  @query('play-pause-button') private playPauseButton!: PlayPauseButton;
  @query('toast-message') private toastMessage!: ToastMessage;
  @query('kaoss-pad') private kaossPadElement!: KaossPad;


  constructor(initialPrompts: Map<string, Prompt>) {
    super();
    this.prompts = initialPrompts;
    this.kaossPromptsArray = this.getKaossPadPromptsArray();
    this.audioAnalyser = new AudioAnalyser(this.audioContext);
    this.audioAnalyser.node.connect(this.audioContext.destination); 
    this.outputNode.connect(this.audioAnalyser.node); 
    this.updateAudioLevel = this.updateAudioLevel.bind(this);
  }

  override async connectedCallback() {
    super.connectedCallback();
    if (!process.env.GEMINI_API_KEY) {
      this.toastMessage.show('API Key is missing. Please configure it.');
      this.playbackState = 'stopped';
      return;
    }
    const ua = navigator.userAgent;
    if (/android|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(ua)) {
      this.toastMessage.show('Please try on a desktop for the best experience.')
    }
    await this.connectToSession();
    this.updateAudioLevel(); 
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    if (this.audioLevelRafId) cancelAnimationFrame(this.audioLevelRafId);
    if (this.session) this.session.stop(); 
    this.audioContext.close().catch(console.error); 
  }
  
  private async connectToSession() {
    try {
      this.session = await ai.live.music.connect({
        model: model,
        callbacks: {
          onmessage: async (e: LiveMusicServerMessage) => {
            if (e.setupComplete) {
              this.connectionError = false;
            }
            if (e.filteredPrompt) {
              this.filteredPrompts = new Set([...this.filteredPrompts, e.filteredPrompt.text]);
              this.toastMessage.show(`Prompt filtered: ${e.filteredPrompt.text}. Reason: ${e.filteredPrompt.filteredReason}`);
              this.requestUpdate(); 
            }
            if (e.serverContent?.audioChunks !== undefined && e.serverContent.audioChunks.length > 0) {
              if (this.playbackState === 'paused' || this.playbackState === 'stopped') return;
              const audioBuffer = await decodeAudioData(
                decode(e.serverContent.audioChunks[0].data),
                this.audioContext,
                48000,
                2,
              );
              const source = this.audioContext.createBufferSource();
              source.buffer = audioBuffer;
              source.connect(this.outputNode);
              if (this.nextStartTime === 0) { 
                this.nextStartTime = this.audioContext.currentTime + this.bufferTime;
                setTimeout(() => { 
                  if (this.playbackState === 'loading') this.playbackState = 'playing';
                }, this.bufferTime * 1000);
              }

              if (this.nextStartTime < this.audioContext.currentTime) {
                console.warn("Audio underrun detected. Adjusting start time.");
                this.playbackState = 'loading'; 
                this.nextStartTime = this.audioContext.currentTime + 0.1; 
              }
              source.start(this.nextStartTime);
              this.nextStartTime += audioBuffer.duration;
            }
          },
          onerror: (errorEvent: ErrorEvent) => { 
            console.error('LiveMusicSession error:', errorEvent);
            this.connectionError = true;
            this.stop(); 
            this.toastMessage.show('Connection error. Please try restarting audio.');
          },
          onclose: (closeEvent: CloseEvent) => { 
            console.log('LiveMusicSession connection closed:', closeEvent);
            if (!closeEvent.wasClean || closeEvent.code !== 1000) { 
                this.connectionError = true;
                if (this.playbackState !== 'stopped') this.stop();
                this.toastMessage.show('Connection closed unexpectedly. Please restart audio.');
            }
          },
        },
      });
      this.connectionError = false; 
      if (this.getPromptsToSend().length > 0) {
        await this.setSessionPrompts();
      }
    } catch (err) {
        console.error("Failed to connect to LiveMusicSession:", err);
        this.toastMessage.show(`Failed to connect: ${(err as Error).message}`);
        this.playbackState = 'stopped';
        this.connectionError = true;
    }
  }

  private getPromptsToSend(): { text: string; weight: number }[] {
    return Array.from(this.prompts.values())
      .filter(p => !this.filteredPrompts.has(p.text) && p.weight > 0.01) 
      .map(p => ({ text: p.text, weight: p.weight }));
  }

  private setSessionPrompts = throttle(async () => {
    if (!this.session || this.connectionError) {
        if ((this.playbackState === 'playing' || this.playbackState === 'loading') && this.session) {
            this.pause(); 
            this.toastMessage.show("Connection issue, pausing playback.");
        }
        return;
    }

    const promptsToSend = this.getPromptsToSend();
    if (promptsToSend.length === 0 && (this.playbackState === 'playing' || this.playbackState === 'loading')) {
      this.toastMessage.show('All prompts are zero or filtered. Pausing playback.');
      this.pause();
      return;
    }
    
    if (promptsToSend.length > 0 && (this.playbackState === 'playing' || this.playbackState === 'loading' || this.playbackState === 'paused')) {
        try {
          await this.session.setWeightedPrompts({ weightedPrompts: promptsToSend });
        } catch (e) {
          this.toastMessage.show(`Error setting prompts: ${(e as Error).message}`);
          if (this.playbackState === 'playing' || this.playbackState === 'loading') this.pause();
        }
    }
  }, 200); 

  private updateAudioLevel() {
    this.audioLevel = this.audioAnalyser.getCurrentLevel();
    if (this.kaossPadElement) {
        const intensity = Math.min(1, this.audioLevel * 5); 
        const red = Math.round(255 * intensity);
        this.kaossPadElement.updatePuckStyle({ backgroundColor: `rgba(${red}, ${255-red}, 100, 0.95)` });
    }
    this.audioLevelRafId = requestAnimationFrame(this.updateAudioLevel);
  }

  private _updateLocalPrompts(updatedPromptsArray: Prompt[]): boolean {
    let changed = false;
    updatedPromptsArray.forEach(updatedPrompt => {
      const existingPrompt = this.prompts.get(updatedPrompt.promptId);
      if (existingPrompt) {
        if (Math.abs(existingPrompt.weight - updatedPrompt.weight) > 0.001) {
            existingPrompt.weight = updatedPrompt.weight;
            changed = true;
        }
        // Text changes are handled by handlePromptTextChange, not here from KaossPad events
      }
    });
    if (changed) {
      this.prompts = new Map(this.prompts); 
      this.kaossPromptsArray = this.getKaossPadPromptsArray(); // Critical for rendering updated weights
      this.requestUpdate(); 
    }
    return changed;
  }

  private handleKaossInitialPrompts(e: CustomEvent<Prompt[]>) {
    if (this._updateLocalPrompts(e.detail)) {
      setStoredPrompts(this.prompts);
      if (this.kaossPadElement) {
        this.kaossPadElement.triggerPuckPulse();
      }
    }
  }

  private handleKaossPromptsUpdate(e: CustomEvent<Prompt[]>) {
    if (this._updateLocalPrompts(e.detail)) {
      this.setSessionPrompts(); 
      setStoredPrompts(this.prompts); 
      if (this.kaossPadElement) {
        this.kaossPadElement.triggerPuckPulse();
      }
    }
  }

  private handlePromptTextChange(event: Event, promptId: string) {
    const inputElement = event.target as HTMLInputElement;
    const newText = inputElement.value;
    const prompt = this.prompts.get(promptId);
    if (prompt && prompt.text !== newText) {
      prompt.text = newText;
      this.prompts = new Map(this.prompts); 
      this.kaossPromptsArray = this.getKaossPadPromptsArray(); 
      this.setSessionPrompts();
      setStoredPrompts(this.prompts);
      // Fix: Pass property name as a string to requestUpdate
      this.requestUpdate('kaossPromptsArray'); // Ensure inputs re-render if needed
      if (this.kaossPadElement) {
        this.kaossPadElement.triggerPuckPulse();
      }
    }
  }

  private getPromptPositionClass(index: number): string {
    if (index === 0) return 'top-left';    // Top-Left
    if (index === 1) return 'top-right';   // Top-Right
    if (index === 2) return 'bottom-left'; // Bottom-Left
    if (index === 3) return 'bottom-right';// Bottom-Right
    return '';
  }

  private readonly makeBackground = throttle(() => {
      const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
      const MAX_WEIGHT_FOR_VIS = 2.0; 
      const MAX_ALPHA = 0.6; 

      const bg: string[] = [];
      const cornerPrompts = this.kaossPromptsArray; 

      if (cornerPrompts.length !== 4) return ''; 

      const positions = ["0% 0%", "100% 0%", "0% 100%", "100% 100%"]; 

      cornerPrompts.forEach((p, i) => {
        const weightRatio = clamp01(p.weight / MAX_WEIGHT_FOR_VIS);
        const alphaPct = weightRatio * MAX_ALPHA;
        const alphaHex = Math.round(alphaPct * 255).toString(16).padStart(2, '0');
        
        const stopDistance = weightRatio * 80 + 10; 

        const s = `radial-gradient(circle at ${positions[i]}, ${p.color}${alphaHex} 0%, ${p.color}00 ${stopDistance}vmin)`;
        bg.push(s);
      });

      return bg.join(', ');
    }, 30); 


  private pause() {
    if (!this.session || this.playbackState === 'paused' || this.playbackState === 'stopped') return;
    this.session.pause();
    this.playbackState = 'paused';
    this.outputNode.gain.setValueAtTime(this.outputNode.gain.value, this.audioContext.currentTime);
    this.outputNode.gain.linearRampToValueAtTime(0, this.audioContext.currentTime + 0.1);
  }

  private async play() {
    if (this.connectionError || !this.session) {
        this.toastMessage.show("Connection issue. Attempting to reconnect...");
        await this.connectToSession(); 
        if (this.connectionError || !this.session) {
            this.toastMessage.show("Reconnect failed. Please check connection or refresh.");
            return;
        }
    }
    
    if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
    }

    const promptsToSend = this.getPromptsToSend();
    if (promptsToSend.length === 0) {
      this.toastMessage.show('No active prompts. Interact with the pad to play.');
      return;
    }
    
    await this.session.setWeightedPrompts({ weightedPrompts: promptsToSend });

    this.session.play();
    this.playbackState = 'loading'; 
    
    this.outputNode.gain.setValueAtTime(0, this.audioContext.currentTime); 
    this.outputNode.gain.linearRampToValueAtTime(1, this.audioContext.currentTime + 0.2); 
    
    this.nextStartTime = 0;
  }

  private stop() {
    if (!this.session) return;
    this.session.stop();
    this.playbackState = 'stopped';
    this.outputNode.gain.setValueAtTime(0, this.audioContext.currentTime); 
    this.nextStartTime = 0; 
  }

  private async handlePlayPause() {
    if (this.playbackState === 'playing' || this.playbackState === 'loading') {
      this.pause();
    } else { 
      await this.play(); 
    }
  }

  private resetPrompts() {
    this.prompts = buildDefaultPrompts(); 
    this.kaossPromptsArray = this.getKaossPadPromptsArray();
    this.filteredPrompts.clear(); 
    
    if (this.kaossPadElement) {
        this.kaossPadElement.prompts = this.getKaossPadPromptsArray(); 
        this.kaossPadElement.resetPuckAndDispatch(); // This will trigger initial prompts update & pulse
    } else {
        const centerWeights = Array.from(this.prompts.values()).map(p => ({ ...p, weight: 0.5 * 2 }));
        this.handleKaossInitialPrompts(new CustomEvent('kaoss-initial-prompts-update', {detail: centerWeights}));
    }
    this.toastMessage.show("Prompts reset to default.");
  }
  
  private getKaossPadPromptsArray(): Prompt[] {
      return Array.from(this.prompts.values());
  }

  override render() {
    const bgStyles = styleMap({
      backgroundImage: this.makeBackground(),
    });

    return html`
      <div id="background" style=${bgStyles}></div>
      <div id="buttons">
        <button class="control-button" @click=${this.resetPrompts} aria-label="Reset Prompts">Reset</button>
      </div>

      <div id="kaoss-pad-wrapper">
        ${this.kaossPromptsArray.map((prompt, index) => html`
          <input
            type="text"
            class="prompt-input ${this.getPromptPositionClass(index)}"
            .value=${prompt.text}
            style="background-color: ${prompt.color}22; color: ${prompt.color}; border-color: ${prompt.color}aa; --focus-color: ${prompt.color};"
            @input=${(e: Event) => this.handlePromptTextChange(e, prompt.promptId)}
            aria-label="Prompt for ${this.getPromptPositionClass(index).replace('-', ' ')} corner"
          />
        `)}
        <div id="kaoss-pad-container">
          <kaoss-pad 
              .prompts=${this.kaossPromptsArray}
              @kaoss-initial-prompts-update=${this.handleKaossInitialPrompts}
              @kaoss-prompts-update=${this.handleKaossPromptsUpdate}
          ></kaoss-pad>
        </div>
      </div>

      <play-pause-button 
        .playbackState=${this.playbackState} 
        @click=${this.handlePlayPause}
        aria-label=${this.playbackState === 'playing' || this.playbackState === 'loading' ? 'Pause music' : 'Play music'}
      ></play-pause-button>
      <toast-message></toast-message>
    `;
  }
}

async function main(parent: HTMLElement) {
  const initialPrompts = getInitialPrompts(); 

  const appComponent = new PromptDjKaoss(initialPrompts);
  parent.appendChild(appComponent);
}

function getInitialPrompts(): Map<string, Prompt> {
  const { localStorage } = window;
  const storedPromptsJSON = localStorage.getItem('prompts');

  if (storedPromptsJSON) {
    try {
      const storedPromptsArray = JSON.parse(storedPromptsJSON) as Prompt[];
      if (Array.isArray(storedPromptsArray) && storedPromptsArray.length === 4) {
          const promptMap = new Map<string, Prompt>();
          let allValid = true;
          const expectedPromptIds = ['kaoss-0', 'kaoss-1', 'kaoss-2', 'kaoss-3'];
          storedPromptsArray.forEach((p, i) => {
            if (typeof p.promptId === 'string' && p.promptId === expectedPromptIds[i] && 
                typeof p.text === 'string' && 
                typeof p.weight === 'number' && 
                typeof p.color === 'string') {
                promptMap.set(p.promptId, p);
            } else {
                allValid = false;
                console.warn(`Stored prompt at index ${i} or its ID ${p.promptId} is invalid. Expected ${expectedPromptIds[i]}`);
            }
          });

          if (allValid && promptMap.size === 4) {
            console.log('Loading stored Kaoss prompts', promptMap);
            return promptMap;
          } else {
            console.warn('Stored prompts format invalid, incomplete, or IDs mismatched, using defaults.');
          }
      } else {
        console.warn('Stored prompts not an array of 4, using defaults.');
      }
    } catch (e) {
      console.error('Failed to parse stored prompts, using defaults.', e);
    }
  }
  localStorage.removeItem('prompts'); 
  console.log('Using default Kaoss prompts');
  return buildDefaultPrompts();
}

function buildDefaultPrompts(): Map<string, Prompt> {
  const prompts = new Map<string, Prompt>();
  const numKaossPrompts = 4;
  const initialWeight = 0.5; 

  for (let i = 0; i < numKaossPrompts; i++) {
    const promptId = `kaoss-${i}`; 
    const defaultPromptData = DEFAULT_PROMPTS[i % DEFAULT_PROMPTS.length]; 
    prompts.set(promptId, {
      promptId,
      text: defaultPromptData.text,
      weight: initialWeight, 
      color: defaultPromptData.color,
    });
  }
  return prompts;
}

function setStoredPrompts(prompts: Map<string, Prompt>) {
  const storedPromptsArray: Prompt[] = [];
  ['kaoss-0', 'kaoss-1', 'kaoss-2', 'kaoss-3'].forEach(id => {
    const p = prompts.get(id);
    if (p) storedPromptsArray.push(p);
  });
  
  if (storedPromptsArray.length === 4) {
    try {
      localStorage.setItem('prompts', JSON.stringify(storedPromptsArray));
    } catch (e) {
      console.error("Error saving prompts to localStorage:", e);
    }
  } else {
    console.error("Attempted to save prompts with incorrect count/IDs.");
  }
}

main(document.body);

declare global {
  interface HTMLElementTagNameMap {
    'prompt-dj-kaoss': PromptDjKaoss; 
    'kaoss-pad': KaossPad;
    'play-pause-button': PlayPauseButton;
    'toast-message': ToastMessage
  }
}

