/**
 * @fileoverview Control real time music with a snake game
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {css, html, LitElement} from 'lit';
import {customElement, property, query, state} from 'lit/decorators.js';
import {styleMap} from 'lit/directives/style-map.js';

import {decode, decodeAudioData} from './utils';

interface Prompt {
  promptId: string;
  color: string;
  text: string;
  weight: number;
  count?: number;
}

interface Position {
  x: number;
  y: number;
}

interface Pellet extends Position {
  promptId: string;
}

type PlaybackState = 'stopped' | 'playing' | 'loading' | 'paused';

const PROMPT_TEXT_PRESETS = [
  'Bossa Nova',
  'Minimal Techno',
  'Drum and Bass',
  'Post Punk',
  'Shoegaze',
  'Funk',
  'Chiptune',
  'Lush Strings',
  'Sparkling Arpeggios',
  'Staccato Rhythms',
  'Punchy Kick',
  'Dubstep',
  'K Pop',
  'Neo Soul',
  'Trip Hop',
  'Thrash',
  '303 Acid Bass', '60s Psychedelic Rock', '808 Hip Hop Beat', 'Accordion', 'Acid Jazz', 'Afrobeat', 'Alternative Country', 'Alto Saxophone', 'American Folk', 'Avant-Garde Jazz', 'Bagpipes', 'Balalaika Ensemble', 'Banjo', 'Baroque', 'Bass Clarinet', 'Bassoon', 'Bengal Baul', 'Bhangra', 'Bluegrass', 'Blues Rock', 'Bongos', 'Boomy Bass', 'Bossa Nova', 'Bouzouki', 'Breakbeat', 'Buchla Synths', 'Cavaquinho', 'Cello', 'Celtic Folk', 'Chamber Music', 'Charango', 'Chillout', 'Chiptune', 'Classic Rock', 'Clavichord', 'Conga Drums', 'Congo Drums', 'Contemporary R&B', 'Country', 'Cumbia', 'Cumbia sonidera', 'Deep House', 'Delta Blues', 'Didgeridoo', 'Digital Hardcore', 'Dirty Synths', 'Disco Funk', 'Djembe', 'Doo Wop', 'Drum & Bass', 'Drumline', 'Dubstep', 'Dulcimer', 'EBM', 'EDM', 'Electro Swing', 'Erhu', 'Fiddle', 'Flamenco Guitar', 'Funk Drummer', 'Funk Drums', 'Funk Metal', 'G-funk', 'Gamelan', 'Garage Rock', 'Glitch Hop', 'Glockenspiel', 'Gregorian Chant', 'Grime', 'Guitar', 'Gypsy Jazz', 'Hang Drum', 'Hard Bop Jazz', 'Hard Rock', 'Harmonica', 'Harp', 'Harpsichord', 'Heavy Metal', 'Hurdy-gurdy', 'Hyperpop', 'Indian Classical', 'Indie Electronic', 'Indie Folk', 'Indie Pop', 'Industrial', 'Industrial Rock', 'Irish Folk', 'Jam Band', 'Jamaican Dub', 'Jazz Fusion', 'Jersey Club', 'K-Pop', 'Kalimba', 'Klezmer', 'Koto', 'Latin Jazz', 'LinnDrum', 'Lo-Fi Hip Hop', 'Lute', 'Lyre', 'Mandolin', 'Maracas', 'Marching Band', 'Mariachi', 'Marimba', 'Mbira', 'Mellotron', 'Merengue', 'Metallic Twang', 'Minimal Techno', 'Moog Oscillations ', 'Moombahton', 'Neo-Soul', 'New Jack Swing', 'New Wave', 'Nightcore', 'Ocarina', 'Orchestral Score', 'Oud', 'Persian Tar', 'Piano Ballad', 'Pipa', 'Polka', 'Pop Punk', 'Post Rock', 'Post-Punk', 'Precision Bass', 'Progressive House', 'Psytrance', 'R&B', 'Ragga Jungle', 'Ragtime Piano', 'Ranchera', 'Reggae', 'Reggaeton', 'Renaissance Music', 'Rhodes Piano', 'Salsa', 'Samba', 'Sarod', 'Shamisen', 'Shoegaze', 'Shredding Guitar', 'Sitar', 'Ska', 'Slide Guitar', 'Smooth Pianos', 'Snappy Snare', 'Soprano Saxophone', 'Spacey Synths', 'Steel Drum', 'Surf Rock', 'Synth Pads', 'Synthpop', 'TR-909 Drum Machine', 'Tabla', 'Tango', 'Techno', 'Terrible Drummer', 'Thrash Metal', 'Trance', 'Trap Beat', 'Trip Hop', 'Trumpet', 'Tuba', 'Ukulele', 'Vaporwave', 'Vibraphone', 'Viola Ensemble', 'Warm Acoustic Guitar', 'West Coast Hip Hop', 'Witch house', 'Woodwinds',
];

const COLORS = [
  '#9900ff', '#5200ff', '#ff25f6', '#2af6de', '#ffdd28', '#3dffab', '#d8ff3e', '#d9b2ff', '#ff5722', '#00bcd4', '#4caf50'
];

function getRandomPromptText(exclude: string[] = []): string {
  const available = PROMPT_TEXT_PRESETS.filter(p => !exclude.includes(p));
  if (available.length === 0) return PROMPT_TEXT_PRESETS[Math.floor(Math.random() * PROMPT_TEXT_PRESETS.length)];
  return available[Math.floor(Math.random() * available.length)];
}

function getUnusedRandomColor(usedColors: string[]): string {
  const availableColors = COLORS.filter((c) => !usedColors.includes(c));
  if (availableColors.length === 0) {
    return COLORS[Math.floor(Math.random() * COLORS.length)];
  }
  return availableColors[Math.floor(Math.random() * availableColors.length)];
}

@customElement('snake-game')
class LyriaSnakeGame extends LitElement {
  static override styles = css`
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      background: #111;
      overflow: hidden;
      font-family: 'Google Sans', sans-serif;
    }
    
    .game-container {
      display: flex;
      width: 100vw;
      height: 100vh;
      background: #0d0d0d;
    }

    .sidebar {
      width: 320px;
      background: #1a1a1a;
      border-right: 1px solid #333;
      padding: 30px;
      display: flex;
      flex-direction: column;
      z-index: 10;
      color: white;
      box-shadow: 5px 0 15px rgba(0,0,0,0.5);
      flex-shrink: 0;
    }

    .main-area {
      flex: 1;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }

    .score-board {
      margin-bottom: 30px;
    }

    .score-board h2 {
      margin: 0 0 10px 0;
      font-size: 32px;
      color: #3dffab;
    }

    .score-board h3 {
      margin: 0;
      font-size: 24px;
      color: #ccc;
    }

    .prompt-bar-container {
      background: rgba(0, 0, 0, 0.2);
      border-radius: 8px;
      padding: 15px;
      flex: 1;
      overflow-y: auto;
      opacity: var(--prompts-opacity, 1);
    }

    .prompt-item {
      margin-bottom: 10px;
    }

    .prompt-text {
      color: white;
      font-size: 14px;
      margin-bottom: 4px;
      text-shadow: 1px 1px 2px black;
      font-weight: bold;
    }

    .prompt-bar-bg {
      height: 12px;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 6px;
      overflow: hidden;
    }

    .prompt-bar-fill {
      height: 100%;
      border-radius: 6px;
      transition: width 0.3s ease-out;
    }

    .start-overlay {
      position: absolute;
      inset: 0;
      background: rgba(0,0,0,0.85);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 100;
      color: white;
      text-align: center;
      padding: 40px;
    }

    .start-overlay p {
      max-width: 600px;
      font-size: 18px;
      line-height: 1.5;
    }

    .crazy-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 50;
      mix-blend-mode: screen;
      opacity: 0;
      transition: opacity 0.5s;
    }

    .crazy-mode-active .crazy-overlay {
      opacity: 0.5;
      animation: colorShift 2s linear infinite;
      filter: grayscale(var(--crazy-desat, 0%));
    }
    
    @keyframes colorShift {
      0% { background: rgba(255, 0, 0, 0.5); }
      33% { background: rgba(0, 255, 0, 0.5); }
      66% { background: rgba(0, 0, 255, 0.5); }
      100% { background: rgba(255, 0, 0, 0.5); }
    }

    .crazy-mode-active canvas {
      animation: psychoShake 0.1s infinite alternate;
      filter: hue-rotate(90deg) contrast(1.5) saturate(2) grayscale(var(--crazy-desat, 0%));
      animation-play-state: var(--crazy-shake-state, paused);
    }
    
    @keyframes psychoShake {
      0% { transform: translate(0, 0); }
      100% { transform: translate(4px, -4px); }
    }

    button.play-btn {
      background: #5200ff;
      color: white;
      border: none;
      border-radius: 20px;
      padding: 10px 30px;
      font-size: 24px;
      cursor: pointer;
      font-family: 'Google Sans', sans-serif;
      margin-top: 20px;
      transition: transform 0.2s;
    }

    button.play-btn:hover:not(:disabled) {
      transform: scale(1.05);
    }
    
    button.play-btn:disabled {
      background: #555;
      cursor: not-allowed;
      opacity: 0.7;
    }

    canvas {
      display: block;
      background: rgba(17, 17, 17, 0.8);
      box-shadow: 0 0 20px rgba(0,0,0,0.8);
      border: 1px solid #333;
      border-radius: 4px;
    }
  `;

  @query('canvas') private canvas!: HTMLCanvasElement;
  @state() private playbackState: PlaybackState = 'stopped';
  @state() private prompts: Prompt[] = [];
  @state() private level = 1;
  @state() private score = 0;
  @state() private gameWon = false;
  @state() private crazyMode = false;
  @state() private sessionReady = false;
  @state() private connectionError: string | null = null;
  
  private crazyModeTimer = 0;

  private ws: WebSocket | null = null;
  private isDisconnected = false;
  private reconnectTimeout = 0;
  private readonly sampleRate = 48000;
  private audioContext = new (window.AudioContext || window.webkitAudioContext)({sampleRate: this.sampleRate});
  private outputNode: GainNode = this.audioContext.createGain();
  private nextStartTime = 0;
  private readonly bufferTime = 2;

  // Game state
  private gridCols = 40;
  private gridRows = 40;
  private cellSize = 20;
  private snake: {pos: Position, color: string}[] = [];
  private direction: Position = {x: 1, y: 0};
  private nextDirection: Position = {x: 1, y: 0};
  private pellets: Pellet[] = [];
  private mushroom: Position | null = null;
  private lastTime = 0;
  private stepAccumulator = 0;
  private stepInterval = 100; // ms per step
  private gameLoopId = 0;
  private crazyTimeout = 0;
  private hueShift = 0;

  constructor() {
    super();
    this.outputNode.connect(this.audioContext.destination);
    this.handleKeyDown = this.handleKeyDown.bind(this);
    this.handleResize = this.handleResize.bind(this);
  }

  override connectedCallback() {
    super.connectedCallback();
    this.isDisconnected = false;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('resize', this.handleResize);
    this.initPrompts();
    this.resetGame();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.isDisconnected = true;
    if (this.reconnectTimeout) {
      clearTimeout(this.reconnectTimeout);
      this.reconnectTimeout = 0;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
      this.ws = null;
    }
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('resize', this.handleResize);
    cancelAnimationFrame(this.gameLoopId);
  }

  override firstUpdated() {
    this.handleResize();
    requestAnimationFrame((t) => this.gameLoop(t));
    this.connectToSession();
  }

  private handleResize() {
    if (!this.canvas) return;
    const container = this.canvas.parentElement;
    if (!container) return;
    const padding = 60;
    const size = Math.min(container.clientWidth - padding, container.clientHeight - padding);
    this.canvas.width = size;
    this.canvas.height = size;
    this.cellSize = size / this.gridCols;
  }

  private initPrompts() {
    let usedColors: string[] = [];
    let usedTexts: string[] = [];
    const newPrompts: Prompt[] = [];
    
    const numPrompts = Math.min(this.level + 1, 10);
    
    for (let i = 0; i < numPrompts; i++) {
      const text = getRandomPromptText(usedTexts);
      usedTexts.push(text);
      const color = getUnusedRandomColor(usedColors);
      usedColors.push(color);
      
      newPrompts.push({
        promptId: `p${i}`,
        color,
        text,
        weight: 1 / numPrompts,
      });
    }
    this.prompts = newPrompts;
  }

  private resetGame() {
    this.level = 1;
    this.score = 0;
    this.gameWon = false;
    this.initPrompts();
    this.resetSnakeAndGrid();
  }

  private resetSnakeAndGrid() {
    const center = { x: Math.floor(this.gridCols / 2), y: Math.floor(this.gridRows / 2) };
    this.snake = [
      {pos: {x: center.x, y: center.y}, color: '#fff'},
      {pos: {x: center.x - 1, y: center.y}, color: '#fff'},
      {pos: {x: center.x - 2, y: center.y}, color: '#fff'}
    ];
    this.direction = {x: 1, y: 0};
    this.nextDirection = {x: 1, y: 0};
    
    this.pellets = [];
    this.prompts.forEach(p => {
      for(let i=0; i<5; i++) {
        this.spawnPellet(p.promptId);
      }
    });
    this.mushroom = null;
  }

  private getRandomEmptyPosition(): Position {
    let pos: Position;
    let safe = false;
    let tries = 0;
    while (!safe && tries < 100) {
      pos = {
        x: Math.floor(Math.random() * (this.gridCols - 2)) + 1,
        y: Math.floor(Math.random() * (this.gridRows - 2)) + 1
      };
      
      const inSnake = this.snake.some(s => s.pos.x === pos.x && s.pos.y === pos.y);
      const inPellets = this.pellets.some(p => p.x === pos.x && p.y === pos.y);
      const inMushroom = this.mushroom?.x === pos.x && this.mushroom?.y === pos.y;
      
      if (!inSnake && !inPellets && !inMushroom) {
        safe = true;
      }
      tries++;
    }
    return pos! || {x: 0, y: 0};
  }

  private spawnPellet(promptId: string) {
    const pos = this.getRandomEmptyPosition();
    this.pellets.push({ ...pos, promptId });
  }

  private spawnMushroom() {
    this.mushroom = this.getRandomEmptyPosition();
  }

  private handleTogglePause() {
    if (this.playbackState === 'playing') {
      this.playbackState = 'paused';
      this.audioContext.suspend();
      this.sendWsMessage({ type: 'pause' });
    } else if (this.playbackState === 'paused') {
      this.playbackState = 'playing';
      this.audioContext.resume();
      this.sendWsMessage({ type: 'play' });
    }
  }

  private handleKeyDown(e: KeyboardEvent) {
    switch (e.key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        if (this.direction.y === 0) this.nextDirection = {x: 0, y: -1};
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        if (this.direction.y === 0) this.nextDirection = {x: 0, y: 1};
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        if (this.direction.x === 0) this.nextDirection = {x: -1, y: 0};
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        if (this.direction.x === 0) this.nextDirection = {x: 1, y: 0};
        break;
    }
  }

  private gameLoop(time: number) {
    const dt = time - this.lastTime;
    this.lastTime = time;

    if (this.playbackState === 'playing' || this.playbackState === 'loading') {
      this.stepAccumulator += dt;
      if (this.stepAccumulator >= this.stepInterval) {
        this.stepAccumulator -= this.stepInterval;
        this.updateGame();
      }
    }
    
    this.drawGame(dt);
    this.gameLoopId = requestAnimationFrame((t) => this.gameLoop(t));
  }

  private updateGame() {
    this.direction = this.nextDirection;
    const head = this.snake[0];
    const newHeadPos: Position = {
      x: head.pos.x + this.direction.x,
      y: head.pos.y + this.direction.y
    };

    // Screen wrap
    if (newHeadPos.x < 0) newHeadPos.x = this.gridCols - 1;
    if (newHeadPos.x >= this.gridCols) newHeadPos.x = 0;
    if (newHeadPos.y < 0) newHeadPos.y = this.gridRows - 1;
    if (newHeadPos.y >= this.gridRows) newHeadPos.y = 0;

    // Self collision -> reset
    if (this.snake.some(s => s.pos.x === newHeadPos.x && s.pos.y === newHeadPos.y)) {
      this.playbackState = 'stopped';
      this.stopAudio();
      return;
    }

    let atePelletIndex = this.pellets.findIndex(p => p.x === newHeadPos.x && p.y === newHeadPos.y);
    let ateMushroom = false;

    if (this.mushroom && this.mushroom.x === newHeadPos.x && this.mushroom.y === newHeadPos.y) {
      ateMushroom = true;
      this.mushroom = null;
    }

    if (ateMushroom) {
      this.score += 500 * this.level;
      if (this.level >= 9) {
          this.gameWon = true;
          this.playbackState = 'stopped';
          this.stopAudio();
          return;
      } else {
          this.level++;
          this.triggerCrazyMode();
          this.snake.unshift({pos: newHeadPos, color: '#FFF'});
      }
    } else if (atePelletIndex >= 0) {
      const pellet = this.pellets[atePelletIndex];
      const promptIndex = this.prompts.findIndex(p => p.promptId === pellet.promptId);
      if (promptIndex >= 0) {
        const pColor = this.prompts[promptIndex].color;
        this.increaseWeight(pellet.promptId);
        this.sendWeights();

        let multiplier = this.crazyMode ? 5 : 1;
        this.score += Math.round(10 * this.level * multiplier);
        
        // grow snake
        this.snake.unshift({pos: newHeadPos, color: pColor});
        
        // respawn pellet
        this.pellets.splice(atePelletIndex, 1);
        this.spawnPellet(pellet.promptId);
      }
    } else {
      // normal move
      this.snake.unshift({pos: newHeadPos, color: head.color});
      this.snake.pop();
    }
  }

  private increaseWeight(promptId: string) {
    const amount = 0.10;
    const target = this.prompts.find((p) => p.promptId === promptId);
    if (!target) return;
    
    // Add amount
    let actualIncrease = Math.min(amount, 1.0 - target.weight);
    if (actualIncrease <= 0) return;

    target.weight += actualIncrease;

    // Subtract from others
    const others = this.prompts.filter((p) => p.promptId !== promptId && p.weight > 0);
    let totalOtherWeight = others.reduce((sum, p) => sum + p.weight, 0);

    if (totalOtherWeight > 0) {
      others.forEach((p) => {
        const reduceAmount = actualIncrease * (p.weight / totalOtherWeight);
        p.weight = Math.max(0, p.weight - reduceAmount);
      });
    }
    
    // Normalize to handle float imprecision
    const sum = this.prompts.reduce((sum, p) => sum + p.weight, 0);
    if (sum > 0) {
        this.prompts.forEach((p) => p.weight /= sum);
    }
    
    this.requestUpdate();

    if (target.weight >= 0.999 && !this.mushroom) {
        target.weight = 1.0;
        this.prompts.forEach((p) => { if (p.promptId !== promptId) p.weight = 0; });
        this.spawnMushroom();
    }
  }

  private triggerCrazyMode() {
    this.crazyMode = true;
    this.crazyModeTimer = 0;
    this.pellets = [];
    this.mushroom = null;
    
    this.initPrompts();
    this.sendWeights();
    this.prompts.forEach(p => {
      for(let i=0; i<5; i++) {
        this.spawnPellet(p.promptId);
      }
    });

    this.stepInterval = 50;
  }

  private drawGame(dt: number) {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = 'rgba(17, 17, 17, 0.4)';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    let globalPelletOpacity = 1.0;

    if (this.crazyMode) {
      this.crazyModeTimer += dt;
      let flashSpeed = 2.0;

      this.style.setProperty('--crazy-shake-state', 'running');
      this.hueShift = (this.hueShift + dt * flashSpeed) % 360;

      if (this.crazyModeTimer >= 5000) {
          this.crazyMode = false;
          this.stepInterval = 100;
          this.crazyModeTimer = 0;
          this.style.setProperty('--crazy-shake-state', 'paused');
          this.style.setProperty('--prompts-opacity', '1');
      }
    }

    const ox = (this.canvas.width - this.gridCols * this.cellSize) / 2;
    const oy = (this.canvas.height - this.gridRows * this.cellSize) / 2;

    ctx.save();
    ctx.translate(ox, oy);

    // No extra inline desaturation since css handles it.

    // Draw grid lines
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 1;
    for (let c = 0; c <= this.gridCols; c++) {
      ctx.beginPath(); ctx.moveTo(c * this.cellSize, 0); ctx.lineTo(c * this.cellSize, this.gridRows * this.cellSize); ctx.stroke();
    }
    for (let r = 0; r <= this.gridRows; r++) {
      ctx.beginPath(); ctx.moveTo(0, r * this.cellSize); ctx.lineTo(this.gridCols * this.cellSize, r * this.cellSize); ctx.stroke();
    }

    // Draw mushroom
    if (this.mushroom) {
      const cx = this.mushroom.x * this.cellSize + this.cellSize / 2;
      const cy = this.mushroom.y * this.cellSize + this.cellSize / 2;
      const now = Date.now();
      const pulseScale = 1 + 0.2 * Math.sin(now / 150);
      const blurAmount = 15 + 10 * Math.sin(now / 150);
      
      ctx.save();
      ctx.translate(cx, cy);
      
      // Glow
      ctx.shadowColor = `hsl(${(now / 10) % 360}, 100%, 70%)`;
      ctx.shadowBlur = blurAmount;
      
      if (this.crazyMode) {
          ctx.rotate((this.hueShift * Math.PI) / 180);
      }
      
      ctx.scale(pulseScale, pulseScale);
      
      ctx.font = `${this.cellSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🍄', 0, 0);
      
      ctx.restore();
    }

    // Draw pellets
    for (const pellet of this.pellets) {
      const pData = this.prompts.find(p => p.promptId === pellet.promptId);
      if (pData) {
        ctx.fillStyle = pData.color;
        ctx.globalAlpha = globalPelletOpacity;
        const cx = pellet.x * this.cellSize + this.cellSize / 2;
        const cy = pellet.y * this.cellSize + this.cellSize / 2;
        ctx.beginPath();
        ctx.arc(cx, cy, this.cellSize / 2 - 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1.0;
      }
    }

    // Draw snake
    for (let i = 0; i < this.snake.length; i++) {
       const segment = this.snake[i];
       if (this.crazyMode) {
          ctx.fillStyle = `hsl(${(this.hueShift + i * 10) % 360}, 100%, 50%)`;
       } else {
          ctx.fillStyle = segment.color;
       }
       ctx.fillRect(segment.pos.x * this.cellSize + 1, segment.pos.y * this.cellSize + 1, this.cellSize - 2, this.cellSize - 2);
    }

    ctx.restore();
  }

  private sendWsMessage(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private async sendMusicConfig(temp?: number, topK?: number) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      const config: Record<string, number> = { guidance: 6.0 };
      if (temp !== undefined) config.temperature = temp;
      if (topK !== undefined) config.topK = topK;
      this.sendWsMessage({
        type: 'setMusicGenerationConfig',
        musicGenerationConfig: config,
      });
    } catch(e) {
      console.error(e);
    }
  }

  private async connectToSession() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    // Add timeout in case network hangs silently
    const connectionTimeout = setTimeout(() => {
      if (!this.sessionReady) {
        this.connectionError = "Connection timed out. Please refresh or check your internet.";
        console.error(this.connectionError);
      }
    }, 15000);

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws/music`);
      this.ws = ws;

      ws.onmessage = async (event: MessageEvent) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'setupComplete') {
            console.log('Setup complete!');
            clearTimeout(connectionTimeout);
            this.sessionReady = true;
            this.connectionError = null;
          } else if (msg.type === 'audioChunk' && msg.data) {
            if (this.playbackState === 'paused' || this.playbackState === 'stopped') return;

            const audioBuffer = await decodeAudioData(
              decode(msg.data),
              this.audioContext,
              48000,
              2,
            );
            const source = this.audioContext.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(this.outputNode);

            if (this.nextStartTime === 0) {
              console.log('First audio chunk received, buffering...');
              this.nextStartTime = this.audioContext.currentTime + this.bufferTime;
              setTimeout(() => {
                console.log('Buffer time elapsed, starting playback...');
                if (this.playbackState === 'loading') {
                  this.playbackState = 'playing';
                }
              }, this.bufferTime * 1000);
            }

            if (this.nextStartTime < this.audioContext.currentTime) {
              console.log('under run');
              this.playbackState = 'loading';
              this.nextStartTime = 0;
              return;
            }
            source.start(this.nextStartTime);
            this.nextStartTime += audioBuffer.duration;
          } else if (msg.type === 'error') {
            console.log('Error occurred:', msg.message);
            clearTimeout(connectionTimeout);
            this.connectionError = msg.message || 'Session Error';
            this.stopAudio();
          } else if (msg.type === 'close') {
            console.log('Connection closed.');
            clearTimeout(connectionTimeout);
            this.sessionReady = false;
            this.stopAudio();
          }
        } catch (err) {
          console.error('Error handling server message:', err);
        }
      };

      ws.onerror = () => {
        console.log('Error occurred on WebSocket connection.');
        clearTimeout(connectionTimeout);
        if (!this.connectionError) {
          this.connectionError = 'Session Error';
        }
        this.stopAudio();
      };

      ws.onclose = () => {
        console.log('Connection closed.');
        clearTimeout(connectionTimeout);
        this.ws = null;
        this.sessionReady = false;
        if (this.playbackState !== 'stopped') {
          this.stopAudio();
        }
        if (!this.isDisconnected && !this.connectionError) {
          this.reconnectTimeout = window.setTimeout(() => {
            this.connectToSession();
          }, 2000);
        }
      };
    } catch(err: any) {
      console.error("Connection failed", err);
      clearTimeout(connectionTimeout);
      this.connectionError = err.message || String(err);
      this.stopAudio();
    }
  }

  private async sendWeights() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const weightedPrompts = this.prompts.map(p => ({
      text: p.text,
      weight: p.weight // Server takes weight 0..1 typically, we normalized it
    }));
    try {
      this.sendWsMessage({ type: 'setWeightedPrompts', weightedPrompts });
    } catch(e) {
      console.error(e);
    }
  }

  private async handleStart() {
    if (!this.audioContext) {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 48000 });
      this.outputNode = this.audioContext.createGain();
      this.outputNode.connect(this.audioContext.destination);
    }
    this.outputNode.gain.cancelScheduledValues(this.audioContext.currentTime);
    this.outputNode.gain.setValueAtTime(1, this.audioContext.currentTime);

    await this.audioContext.resume();
    this.resetGame();

    if (this.sessionReady && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendMusicConfig();
      await this.sendWeights();
      this.playbackState = 'loading';
      this.sendWsMessage({ type: 'play' });
    }
  }

  private stopAudio() {
    this.playbackState = 'stopped';
    const currTime = this.audioContext.currentTime;
    // Fade out over 2 seconds
    this.outputNode.gain.cancelScheduledValues(currTime);
    this.outputNode.gain.setValueAtTime(this.outputNode.gain.value, currTime);
    this.outputNode.gain.linearRampToValueAtTime(0, currTime + 2.0);
    
    // Stop the session after fade completes
    setTimeout(() => {
      if (this.playbackState === 'stopped') {
        this.sendWsMessage({ type: 'stop' });
      }
    }, 2000);
    
    this.nextStartTime = 0;
  }

  override render() {
    const parentClasses = { 'crazy-mode-active': this.crazyMode };

    return html`
      <div class="game-container ${this.crazyMode ? 'crazy-mode-active' : ''}">
        <div class="sidebar">
          <div class="score-board">
            <h2>Score: ${this.score}</h2>
            <h3>Level: ${this.level}</h3>
          </div>

          <div class="prompt-bar-container">
            ${this.prompts.map(p => html`
              <div class="prompt-item">
                <div class="prompt-text">${p.text} - ${(p.weight * 100).toFixed(0)}%</div>
                <div class="prompt-bar-bg">
                  <div class="prompt-bar-fill" style="background: ${p.color}; width: ${p.weight * 100}%"></div>
                </div>
              </div>
            `)}
          </div>

          <div class="controls" style="margin-top: 20px;">
            ${this.playbackState === 'playing' || this.playbackState === 'paused' ? html`
              <button style="background: white; color: black; border: none; border-radius: 4px; padding: 10px 20px; cursor: pointer; font-weight: bold; width: 100%; font-size: 16px;" @click=${this.handleTogglePause}>
                ${this.playbackState === 'paused' ? 'Play' : 'Pause'}
              </button>
            ` : ''}
            ${this.playbackState === 'playing' ? html`
              <div style="color: #888; font-size: 14px; margin-top: 20px; text-align: center;">WASD or Arrows to move</div>
            ` : ''}
          </div>
        </div>

        <div class="main-area">
          <canvas></canvas>
          <div class="crazy-overlay"></div>

          ${this.playbackState === 'stopped' ? html`
            <div class="start-overlay">
              ${this.gameWon ? html`
                 <h1 style="color: #3dffab; font-size: 48px;">You Win!</h1>
                 <p>Congratulations, you reached the final level!</p>
                 <h2>Final Score: ${this.score}</h2>
              ` : html`
                 <h1>Lyria Snake</h1>
                 <p>Steer the music by eating colored pellets representing different genres.</p>
                 <p>Reach 100% of a genre, to unlock the magic 🍄, eat it to level up!</p>
                 <p>Higher level, more genres, more points!</p>
              `}
              <button class="play-btn" ?disabled=${!this.sessionReady} @click=${this.handleStart}>
                ${!this.sessionReady && !this.connectionError ? 'Loading...' : (this.gameWon ? 'Play Again' : 'Start Playing')}
              </button>
              ${this.connectionError ? html`<p style="color: red; margin-top: 10px;">Connection Error: ${this.connectionError}</p>` : ''}
            </div>
          ` : ''}
          
          ${this.playbackState === 'loading' ? html`
            <div class="start-overlay" style="background: rgba(0,0,0,0.5);">
              <h2>Buffering audio...</h2>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }
}

function main(container: HTMLElement) {
  const game = document.createElement('snake-game');
  container.appendChild(game);
}

main(document.body);

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
  interface HTMLElementTagNameMap {
    'snake-game': LyriaSnakeGame;
  }
}
