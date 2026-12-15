/**
 * PromptDJ MIDI frontend for self-hosted Magenta RealTime 2 (MRT2).
 *
 * Recreates the look and behavior of Google's Lyria RealTime "PromptDJ MIDI"
 * AI Studio app: a 4x4 grid of weighted prompt knobs with glowing halos that
 * pulse with the music, a color-blended background, MIDI CC mapping, and one
 * play/pause button. Audio streams from the MRT2 server as 48 kHz stereo PCM16
 * over a binary WebSocket (with an automatic HTTP streaming fallback).
 *
 * Security notes:
 * - No innerHTML / outerHTML / document.write: markup is cloned from static
 *   <template> elements or created with createElement.
 * - The optional access token is kept strictly in memory (never localStorage).
 */
(() => {
  'use strict';

  const MAX_WEIGHT = 2;
  const PROMPT_SEND_THROTTLE_MS = 200;
  const MAX_PROMPT_CHARS = 120;
  // `?transport=http` forces chunked HTTP streaming (for proxies that break WebSockets).
  const FORCE_HTTP = new URLSearchParams(window.location.search).get('transport') === 'http';

  // Same 16 prompts and colors as the original PromptDJ MIDI.
  const DEFAULT_PROMPTS = [
    { color: '#9900ff', text: 'Bossa Nova' },
    { color: '#5200ff', text: 'Chillwave' },
    { color: '#ff25f6', text: 'Drum and Bass' },
    { color: '#2af6de', text: 'Post Punk' },
    { color: '#ffdd28', text: 'Shoegaze' },
    { color: '#2af6de', text: 'Funk' },
    { color: '#9900ff', text: 'Chiptune' },
    { color: '#3dffab', text: 'Lush Strings' },
    { color: '#d8ff3e', text: 'Sparkling Arpeggios' },
    { color: '#d9b2ff', text: 'Staccato Rhythms' },
    { color: '#3dffab', text: 'Punchy Kick' },
    { color: '#ffdd28', text: 'Dubstep' },
    { color: '#ff25f6', text: 'K Pop' },
    { color: '#d8ff3e', text: 'Neo Soul' },
    { color: '#5200ff', text: 'Trip Hop' },
    { color: '#d9b2ff', text: 'Thrash' },
  ];

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  /** @type {{id: string, text: string, color: string, weight: number, cc: number}[]} */
  const prompts = buildInitialPrompts();
  const views = new Map(); // prompt id -> view

  let playbackState = 'stopped'; // 'stopped' | 'loading' | 'playing' | 'paused'
  let serverInfo = null;
  let serverReady = false;
  let statusPollTimer = null;
  let loadingToastActive = false;
  // True after the server hung up on a long-paused session so the GPU can
  // scale to zero. We stay disconnected until the user presses play again.
  let sleeping = false;
  let accessToken = null; // Strictly in-memory.

  // Audio graph
  let audioCtx = null;
  let workletNode = null;
  let analyser = null;
  let freqData = null;
  let audioLevel = 0;
  let bufferedMs = 0;
  let bufferReportsEnabled = false;
  let lastBufferReport = 0;
  let lastRtf = null;

  // Transport
  let transportMode = 'disconnected'; // 'ws' | 'http' | 'disconnected'
  let ws = null;
  let httpSessionId = null;
  let httpConnecting = false;
  let httpAbortCtrl = null;
  let reconnectTimer = null;
  let lastPromptSend = 0;
  let promptSendTimer = null;

  // MIDI
  let midiAccess = null;
  let activeMidiInputId = null;
  let showMidi = false;
  let learnPromptId = null;

  // Model picker (when the server offers more than one MRT2 model)
  const MODEL_LABELS = {
    mrt2_small: 'MRT2 Small (fast)',
    mrt2_base: 'MRT2 Base (hi-fi)',
  };
  const MODEL_COOKIE = 'mrt_model'; // Shared with the other apps (see switcher.js).
  let desiredModel = readCookie(MODEL_COOKIE); // What the listener picked.
  let activeModel = null; // What the server is generating with.
  let modelPollTimer = null;

  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function writeCookie(name, value, maxAgeSeconds) {
    const age = maxAgeSeconds ? `; max-age=${maxAgeSeconds}` : '';
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; samesite=lax${age}`;
  }

  // DOM
  const $ = (id) => document.getElementById(id);
  const appEl = $('app');
  const backgroundEl = $('background');
  const gridEl = $('grid');
  const promptTemplate = $('prompt-template');
  const playBtn = $('play-btn');
  const iconPlay = $('icon-play');
  const iconPause = $('icon-pause');
  const iconLoading = $('icon-loading');
  const toastEl = $('toast');
  const toastMsgEl = $('toast-message');
  const toastCloseBtn = $('toast-close');
  const statusDot = $('status-dot');
  const statusText = $('status-text');
  const statusEl = $('status');
  const midiBtn = $('midi-btn');
  const midiSelect = $('midi-select');
  const modelSelect = $('model-select');
  const authModal = $('auth-modal');
  const authForm = $('auth-form');
  const authInput = $('auth-input');

  function buildInitialPrompts() {
    // Like the original: three random prompts start at weight 1.
    const order = DEFAULT_PROMPTS.map((_, i) => i).sort(() => Math.random() - 0.5);
    const startOn = new Set(order.slice(0, 3));
    return DEFAULT_PROMPTS.map((p, i) => ({
      id: `prompt-${i}`,
      text: p.text,
      color: p.color,
      weight: startOn.has(i) ? 1 : 0,
      cc: i,
    }));
  }

  function activePrompts() {
    return prompts
      .filter((p) => p.text.trim().length > 0 && p.weight > 0.001)
      .map((p) => ({ text: p.text.trim(), weight: Number(p.weight.toFixed(3)) }));
  }

  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------

  let toastTimer = null;

  function showToast(message, { sticky = false } = {}) {
    toastMsgEl.textContent = message;
    toastEl.classList.add('showing');
    clearTimeout(toastTimer);
    if (!sticky) toastTimer = setTimeout(hideToast, 6000);
  }

  function hideToast() {
    clearTimeout(toastTimer);
    loadingToastActive = false;
    toastEl.classList.remove('showing');
  }

  toastCloseBtn.addEventListener('click', hideToast);

  // ---------------------------------------------------------------------------
  // Status chip (top-right): model, GPU, real-time factor, buffer.
  // ---------------------------------------------------------------------------

  function modelLabel(info) {
    if (!info) return 'MRT2';
    const name = activeModel || info.model_size;
    const size = name === 'mrt2_base' ? 'MRT2 Base' : 'MRT2 Small';
    return info.mock_mode ? `${size} (mock)` : size;
  }

  function renderStatus() {
    let tone = 'warn';
    let text;
    if (!serverInfo) {
      tone = 'err';
      text = 'Server unreachable — retrying…';
    } else if (serverInfo.error) {
      tone = 'err';
      text = `${modelLabel(serverInfo)} · failed to load`;
    } else if (!serverReady) {
      text = `${modelLabel(serverInfo)} · warming up GPU (${Math.round(serverInfo.loading_seconds || 0)}s)`;
    } else if (sleeping) {
      text = `${modelLabel(serverInfo)} · idle, GPU released (press play)`;
    } else {
      const parts = [modelLabel(serverInfo)];
      if (serverInfo.device) parts.push(serverInfo.device);
      if (transportMode === 'disconnected') {
        parts.push('connecting…');
      } else {
        tone = 'ok';
        if (typeof lastRtf === 'number') parts.push(`RTF ${lastRtf.toFixed(2)}×`);
        if (playbackState === 'playing' || playbackState === 'loading') {
          parts.push(`buffer ${bufferedMs} ms`);
        }
        if (transportMode === 'http') parts.push('HTTP');
      }
      text = parts.join(' · ');
    }
    statusDot.className = `status-dot ${tone}`;
    statusText.textContent = text;
    if (serverInfo) {
      statusEl.title = [
        `Model: ${serverInfo.model_size}`,
        `Device: ${serverInfo.device || '—'} (${serverInfo.compute_dtype || '—'})`,
        `Warm-up RTF: ${serverInfo.warmup_rtf ?? '—'}`,
        `Transport: ${transportMode}`,
        'RTF < 1.0 means faster than real time.',
      ].join('\n');
    }
  }

  // ---------------------------------------------------------------------------
  // Background: one radial gradient per prompt, positioned by grid location.
  // ---------------------------------------------------------------------------

  let backgroundQueued = false;

  function scheduleBackground() {
    if (backgroundQueued) return;
    backgroundQueued = true;
    requestAnimationFrame(() => {
      backgroundQueued = false;
      const clamp01 = (v) => Math.min(Math.max(v, 0), 1);
      const MAX_BG_WEIGHT = 0.5;
      const MAX_ALPHA = 0.6;
      const layers = prompts.map((p, i) => {
        const alphaPct = clamp01(p.weight / MAX_BG_WEIGHT) * MAX_ALPHA;
        const alpha = Math.round(alphaPct * 0xff).toString(16).padStart(2, '0');
        const stop = p.weight / 2;
        const x = (i % 4) / 3;
        const y = Math.floor(i / 4) / 3;
        return `radial-gradient(circle at ${x * 100}% ${y * 100}%, ${p.color}${alpha} 0px, ${p.color}00 ${stop * 100}%)`;
      });
      backgroundEl.style.backgroundImage = layers.join(', ');
    });
  }

  // ---------------------------------------------------------------------------
  // Weight knobs
  // ---------------------------------------------------------------------------

  const ROT_RANGE = Math.PI * 2 * 0.75;
  const MIN_ROT = -ROT_RANGE / 2 - Math.PI / 2;
  const MAX_ROT = ROT_RANGE / 2 - Math.PI / 2;
  const MIN_HALO_SCALE = 1;
  const MAX_HALO_SCALE = 2;
  const HALO_LEVEL_MODIFIER = 1;

  function describeArc(cx, cy, startAngle, endAngle, radius) {
    const sx = cx + radius * Math.cos(startAngle);
    const sy = cy + radius * Math.sin(startAngle);
    const ex = cx + radius * Math.cos(endAngle);
    const ey = cy + radius * Math.sin(endAngle);
    const largeArc = endAngle - startAngle <= Math.PI ? '0' : '1';
    return `M ${sx} ${sy}A ${radius} ${radius} 0 ${largeArc} 1 ${ex} ${ey}`;
  }

  function renderHalo(view) {
    const w = view.prompt.weight;
    if (w <= 0) {
      view.halo.style.display = 'none';
      return;
    }
    let scale = (w / 2) * (MAX_HALO_SCALE - MIN_HALO_SCALE) + MIN_HALO_SCALE;
    scale += audioLevel * HALO_LEVEL_MODIFIER;
    view.halo.style.display = 'block';
    view.halo.style.background = view.prompt.color;
    view.halo.style.transform = `scale(${scale.toFixed(3)})`;
  }

  function renderKnob(view) {
    const w = view.prompt.weight;
    const rot = MIN_ROT + (w / 2) * (MAX_ROT - MIN_ROT);
    view.dot.setAttribute('transform', `translate(40 40) rotate(${((rot * 180) / Math.PI).toFixed(2)})`);
    view.arc.setAttribute('d', describeArc(40, 40, MIN_ROT, rot, 34.5));
    view.knob.setAttribute('aria-valuenow', w.toFixed(2));
    view.knob.setAttribute('aria-valuetext', `${view.prompt.text}: ${w.toFixed(2)}`);
    renderHalo(view);
  }

  function setWeight(prompt, weight) {
    const w = Math.max(0, Math.min(MAX_WEIGHT, weight));
    if (Math.abs(w - prompt.weight) < 1e-6) return;
    prompt.weight = w;
    const view = views.get(prompt.id);
    if (view) renderKnob(view);
    scheduleBackground();
    schedulePromptSend();
  }

  function setEditable(el) {
    try {
      el.contentEditable = 'plaintext-only';
    } catch (_e) {
      el.contentEditable = 'true'; // Firefox < 136
    }
  }

  function createPromptView(prompt) {
    const root = promptTemplate.content.firstElementChild.cloneNode(true);
    const view = {
      prompt,
      root,
      knob: root.querySelector('.knob'),
      halo: root.querySelector('.halo'),
      dot: root.querySelector('.knob-dot'),
      arc: root.querySelector('.knob-arc'),
      dynSvg: root.querySelector('.knob-dynamic'),
      text: root.querySelector('.prompt-text'),
      cc: root.querySelector('.prompt-cc'),
      lastValidText: prompt.text,
    };
    root.querySelector('.knob-track').setAttribute('d', describeArc(40, 40, MIN_ROT, MAX_ROT, 34.5));
    view.text.textContent = prompt.text;
    view.cc.textContent = `CC:${prompt.cc}`;
    setEditable(view.text);

    // Vertical drag adjusts weight (same sensitivity as the original).
    let dragStartY = 0;
    let dragStartWeight = 0;
    const onMove = (e) => {
      setWeight(prompt, dragStartWeight + (dragStartY - e.clientY) * 0.01);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      document.body.classList.remove('dragging');
    };
    view.dynSvg.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      view.knob.focus({ preventScroll: true });
      dragStartY = e.clientY;
      dragStartWeight = prompt.weight;
      document.body.classList.add('dragging');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
    view.dynSvg.addEventListener('wheel', (e) => {
      e.preventDefault();
      setWeight(prompt, prompt.weight + e.deltaY * -0.0025);
    }, { passive: false });
    view.knob.addEventListener('dblclick', () => {
      setWeight(prompt, prompt.weight > 0 ? 0 : 1);
    });
    view.knob.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.25 : 0.05;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') setWeight(prompt, prompt.weight + step);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') setWeight(prompt, prompt.weight - step);
      else if (e.key === 'Home' || e.key === '0') setWeight(prompt, 0);
      else if (e.key === 'End') setWeight(prompt, MAX_WEIGHT);
      else return;
      e.preventDefault();
    });

    // Editable prompt text (Enter commits, Escape reverts).
    view.text.addEventListener('focus', () => {
      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(view.text);
      sel.removeAllRanges();
      sel.addRange(range);
    });
    view.text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        view.text.blur();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        view.text.textContent = view.lastValidText;
        view.text.blur();
      }
    });
    view.text.addEventListener('paste', (e) => {
      e.preventDefault();
      const pasted = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
      document.execCommand('insertText', false, pasted.replace(/\s+/g, ' '));
    });
    view.text.addEventListener('blur', () => {
      const newText = (view.text.textContent || '').replace(/\s+/g, ' ').trim().slice(0, MAX_PROMPT_CHARS);
      if (!newText) {
        view.text.textContent = view.lastValidText;
      } else {
        view.text.textContent = newText;
        if (newText !== prompt.text) {
          prompt.text = newText;
          view.lastValidText = newText;
          renderKnob(view);
          schedulePromptSend();
        }
      }
      view.text.scrollLeft = 0;
    });

    // MIDI learn: click the CC label, then move a controller.
    view.cc.addEventListener('click', () => {
      learnPromptId = learnPromptId === prompt.id ? null : prompt.id;
      renderLearnMode();
    });

    renderKnob(view);
    return view;
  }

  function renderPrompts() {
    gridEl.replaceChildren();
    views.clear();
    for (const prompt of prompts) {
      const view = createPromptView(prompt);
      views.set(prompt.id, view);
      gridEl.appendChild(view.root);
    }
    scheduleBackground();
  }

  // ---------------------------------------------------------------------------
  // Audio engine (Web Audio API + AudioWorklet ring buffer)
  // ---------------------------------------------------------------------------

  async function ensureAudioReady() {
    if (!audioCtx || !workletNode) {
      const rate = (serverInfo && serverInfo.sample_rate) || 48000;
      const ctx = new AudioContext({ sampleRate: rate, latencyHint: 'interactive' });
      try {
        await ctx.audioWorklet.addModule('/static/audio-worklet.js');
      } catch (err) {
        ctx.close().catch(() => {});
        throw err;
      }
      audioCtx = ctx;
      workletNode = new AudioWorkletNode(audioCtx, 'pcm-stream-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { sampleRate: rate, prebufferSec: 0.3 },
      });
      analyser = audioCtx.createAnalyser();
      analyser.smoothingTimeConstant = 0;
      freqData = new Uint8Array(analyser.frequencyBinCount);
      workletNode.connect(analyser);
      analyser.connect(audioCtx.destination);

      workletNode.port.onmessage = (event) => {
        const msg = event.data;
        if (!msg) return;
        if (msg.type === 'stats') {
          bufferedMs = msg.bufferedMs;
          renderStatus();
          maybeReportBuffer();
        } else if (msg.type === 'started') {
          bufferReportsEnabled = true;
          if (playbackState === 'loading') setPlaybackState('playing');
        } else if (msg.type === 'underrun') {
          if (playbackState === 'playing') setPlaybackState('loading');
        }
      };
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
  }

  function pushPcm(arrayBuffer) {
    if (!workletNode) return;
    workletNode.port.postMessage({ type: 'pcm16', buffer: arrayBuffer }, [arrayBuffer]);
  }

  /**
   * Tell the server how much audio is actually buffered. Sound-card clocks
   * drift relative to the server clock; this keeps the jitter buffer centered
   * over long sessions instead of slowly draining or overflowing.
   */
  function maybeReportBuffer() {
    if (!bufferReportsEnabled) return;
    if (playbackState !== 'playing' && playbackState !== 'loading') return;
    const now = performance.now();
    if (now - lastBufferReport < (transportMode === 'http' ? 1000 : 500)) return;
    lastBufferReport = now;
    sendControl({ type: 'buffer', ms: bufferedMs });
  }

  function animate() {
    requestAnimationFrame(animate);
    let level = 0;
    if (analyser && playbackState === 'playing') {
      analyser.getByteFrequencyData(freqData);
      let sum = 0;
      for (let i = 0; i < freqData.length; i++) sum += freqData[i];
      level = sum / freqData.length / 0xff;
    }
    if (Math.abs(level - audioLevel) > 0.002) {
      audioLevel = level;
      for (const view of views.values()) {
        if (view.prompt.weight > 0) renderHalo(view);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Playback state & transport controls
  // ---------------------------------------------------------------------------

  function setPlaybackState(state) {
    playbackState = state;
    iconPlay.classList.toggle('hidden', state === 'playing' || state === 'loading');
    iconPause.classList.toggle('hidden', state !== 'playing');
    iconLoading.classList.toggle('hidden', state !== 'loading');
    playBtn.setAttribute('aria-label', state === 'playing' || state === 'loading' ? 'Pause' : 'Play');
    renderStatus();
  }

  async function play() {
    if (activePrompts().length === 0) {
      showToast('There needs to be one active prompt to play.');
      setPlaybackState('paused');
      return;
    }
    try {
      await ensureAudioReady();
    } catch (err) {
      showToast(`Could not start audio in this browser: ${err && err.message ? err.message : err}`);
      setPlaybackState('stopped');
      return;
    }
    setPlaybackState('loading');
    bufferReportsEnabled = false; // Re-enabled once the worklet starts playing.
    workletNode.port.postMessage({ type: 'play' });
    if (sleeping) {
      // Reconnect after an idle hang-up; the GPU may need a cold start.
      sleeping = false;
      serverReady = false;
      hideToast();
      pollStatus();
    }
    if (!serverReady) {
      showToast(
        'Warming up Magenta RealTime 2 on the GPU — playback starts automatically when it is ready.',
        { sticky: true },
      );
      loadingToastActive = true;
      return;
    }
    sendPromptsNow();
    sendControl({ type: 'play' });
  }

  function pause() {
    setPlaybackState('paused');
    bufferReportsEnabled = false;
    if (workletNode) workletNode.port.postMessage({ type: 'pause' });
    sendControl({ type: 'pause' });
  }

  async function playPause() {
    if (playbackState === 'playing' || playbackState === 'loading') {
      pause();
    } else {
      await play();
    }
  }

  playBtn.addEventListener('click', () => { playPause(); });

  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || e.repeat) return;
    const target = e.target;
    // Let focused buttons/inputs handle Space natively (avoids a double toggle).
    if (target && (target.isContentEditable || ['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA', 'MRT2-SWITCHER'].includes(target.tagName))) return;
    e.preventDefault();
    playPause();
  });

  // ---------------------------------------------------------------------------
  // Network transport: binary WebSocket + automatic HTTP streaming fallback
  // ---------------------------------------------------------------------------

  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    if (accessToken) h.Authorization = `Bearer ${accessToken}`;
    return h;
  }

  function sendControl(msg) {
    if (transportMode === 'ws' && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return;
    }
    if (transportMode === 'http' && httpSessionId) {
      fetch(`/api/session/${encodeURIComponent(httpSessionId)}/control`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(msg),
      }).then(async (resp) => {
        if (msg.type === 'play' && resp.status === 503) {
          const data = await resp.json().catch(() => ({}));
          stopLocally(data.detail || 'The server is busy streaming to another listener.');
        }
      }).catch(() => {});
    }
  }

  /** The server declined (or handed off) our stream: show it as paused. */
  function stopLocally(message) {
    if (playbackState === 'playing' || playbackState === 'loading') {
      setPlaybackState('paused');
      bufferReportsEnabled = false;
      if (workletNode) workletNode.port.postMessage({ type: 'pause' });
    }
    if (message) showToast(message);
  }

  function sendPromptsNow() {
    clearTimeout(promptSendTimer);
    promptSendTimer = null;
    lastPromptSend = performance.now();
    const active = activePrompts();
    if (active.length === 0 && (playbackState === 'playing' || playbackState === 'loading')) {
      // Same behavior as the Lyria RealTime app.
      showToast('There needs to be one active prompt to play.');
      pause();
      return;
    }
    sendControl({ type: 'prompts', prompts: active });
  }

  /** Throttle prompt updates while a knob is being dragged. */
  function schedulePromptSend() {
    const elapsed = performance.now() - lastPromptSend;
    if (elapsed >= PROMPT_SEND_THROTTLE_MS) {
      sendPromptsNow();
    } else if (!promptSendTimer) {
      promptSendTimer = setTimeout(sendPromptsNow, PROMPT_SEND_THROTTLE_MS - elapsed);
    }
  }

  function onConnected() {
    renderStatus();
    sendPromptsNow();
    const offered = serverInfo && serverInfo.models;
    if (desiredModel && offered && offered[desiredModel] && desiredModel !== serverInfo.default_model) {
      sendControl({ type: 'model', model: desiredModel });
    }
    if (playbackState === 'playing' || playbackState === 'loading') {
      sendControl({ type: 'play' });
    }
  }

  function scheduleReconnect(delayMs) {
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      pollStatus();
    }, delayMs);
  }

  /** The server hung up on a long-paused session: stay offline until play. */
  function enterSleep(idleMinutes) {
    sleeping = true;
    transportMode = 'disconnected';
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    clearTimeout(statusPollTimer);
    statusPollTimer = null;
    if (playbackState === 'playing' || playbackState === 'loading') setPlaybackState('paused');
    const mins = typeof idleMinutes === 'number' && idleMinutes >= 1 ? Math.round(idleMinutes) : null;
    showToast(
      `Paused${mins ? ` for ${mins} min` : ''}, so the GPU was released to save money. ` +
      'Press play to resume (it may take a minute to warm up again).',
      { sticky: true },
    );
    renderStatus();
  }

  function connectWebSocket() {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    if (transportMode === 'http') return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${proto}//${window.location.host}/ws`);
    socket.binaryType = 'arraybuffer';
    ws = socket;
    let opened = false;
    let idleMinutes = null;

    const fallbackTimer = setTimeout(() => {
      if (!opened) {
        try { socket.close(); } catch (_e) { /* ignore */ }
        connectHttpFallback();
      }
    }, 4500);

    socket.onopen = () => {
      opened = true;
      clearTimeout(fallbackTimer);
      transportMode = 'ws';
      if (accessToken) socket.send(JSON.stringify({ type: 'auth', token: accessToken }));
      onConnected();
    };

    socket.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        pushPcm(event.data);
        return;
      }
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch (_e) {
        return;
      }
      if (msg.type === 'ready') {
        serverInfo = { ...serverInfo, ...msg };
        renderModelSelect();
        renderStatus();
      } else if (msg.type === 'telemetry') {
        lastRtf = msg.rtf;
        if (msg.model) setActiveModel(msg.model);
      } else if (msg.type === 'model') {
        if (msg.models && serverInfo) serverInfo.models = msg.models;
      } else if (msg.type === 'idle') {
        idleMinutes = msg.idle_minutes;
      } else if (msg.type === 'busy') {
        stopLocally(msg.message);
      } else if (msg.type === 'preempted') {
        stopLocally(`${msg.message} Press play to bring it back here.`);
      } else if (msg.type === 'error') {
        if (msg.message === 'Unauthorized') {
          showAuthModal();
        } else if (msg.message === 'Model loading') {
          serverReady = false;
        } else {
          showToast(msg.message);
        }
      }
    };

    socket.onerror = () => {
      if (!opened) {
        clearTimeout(fallbackTimer);
        connectHttpFallback();
      }
    };

    socket.onclose = (ev) => {
      clearTimeout(fallbackTimer);
      if (ws === socket) ws = null;
      if (!opened) return;
      transportMode = 'disconnected';
      renderStatus();
      if (ev.code === 1008 && ev.reason === 'Unauthorized') {
        showAuthModal();
        return;
      }
      if (ev.code === 4000 || idleMinutes !== null) {
        enterSleep(idleMinutes);
        return;
      }
      if (playbackState === 'playing') setPlaybackState('loading');
      scheduleReconnect(ev.code === 1013 ? 3000 : 1500);
    };
  }

  async function connectHttpFallback() {
    if (transportMode === 'http' || httpConnecting) return;
    httpConnecting = true;
    try {
      const resp = await fetch('/api/session', { method: 'POST', headers: authHeaders() });
      if (resp.status === 401) {
        showAuthModal();
        return;
      }
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      httpSessionId = data.session_id;
      transportMode = 'http';
      onConnected();
      pumpHttpStream(httpSessionId);
    } catch (_err) {
      transportMode = 'disconnected';
      renderStatus();
      scheduleReconnect(2500);
    } finally {
      httpConnecting = false;
    }
  }

  function decodeBase64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async function pumpHttpStream(sid) {
    if (httpAbortCtrl) httpAbortCtrl.abort();
    httpAbortCtrl = new AbortController();
    let idleEvent = null;
    try {
      const resp = await fetch(`/api/stream/${encodeURIComponent(sid)}`, {
        headers: authHeaders(),
        signal: httpAbortCtrl.signal,
      });
      if (!resp.ok || !resp.body) throw new Error(`Stream HTTP ${resp.status}`);
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let carry = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        carry += decoder.decode(value, { stream: true });
        const lines = carry.split('\n');
        carry = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const chunk = JSON.parse(line);
          if (chunk.pcm_b64) pushPcm(decodeBase64ToArrayBuffer(chunk.pcm_b64));
          if (typeof chunk.rtf === 'number') lastRtf = chunk.rtf;
          if (chunk.model) setActiveModel(chunk.model);
          if (chunk.event === 'idle') idleEvent = chunk;
        }
      }
    } catch (_err) {
      // Fall through to reconnect.
    }
    if (transportMode === 'http') {
      httpSessionId = null;
      if (idleEvent) {
        enterSleep(idleEvent.idle_minutes);
        return;
      }
      transportMode = 'disconnected';
      if (playbackState === 'playing') setPlaybackState('loading');
      renderStatus();
      scheduleReconnect(2000);
    }
  }

  // ---------------------------------------------------------------------------
  // Server readiness (scale-to-zero GPU cold starts take ~1-2 minutes)
  // ---------------------------------------------------------------------------

  function describeStage(info) {
    const stage = info.stage && info.stage !== 'starting' ? info.stage : 'Starting server';
    return `Warming up ${modelLabel(info)} on the GPU: ${stage}… (${Math.round(info.loading_seconds || 0)}s)`;
  }

  async function pollStatus() {
    clearTimeout(statusPollTimer);
    statusPollTimer = null;
    if (sleeping) return; // Don't wake a released GPU until the user presses play.
    let info = null;
    try {
      const resp = await fetch('/api/status', {
        headers: authHeaders(),
        cache: 'no-store',
        redirect: 'manual',
      });
      if (resp.type === 'opaqueredirect') {
        // Identity-Aware Proxy (or another SSO proxy) wants a fresh sign-in.
        showToast('Your sign-in session expired. Reload the page to continue.', { sticky: true });
        statusPollTimer = setTimeout(pollStatus, 15000);
        return;
      }
      if (resp.status === 401) {
        showAuthModal();
        return;
      }
      if (resp.ok) info = await resp.json();
    } catch (_e) {
      info = null;
    }

    if (!info) {
      serverInfo = null;
      renderStatus();
      statusPollTimer = setTimeout(pollStatus, 3000);
      return;
    }

    serverInfo = info;
    serverReady = Boolean(info.ready);
    renderModelSelect();
    renderStatus();

    if (info.ready) {
      if (loadingToastActive) hideToast();
      if (FORCE_HTTP) {
        connectHttpFallback();
      } else {
        connectWebSocket();
      }
    } else if (info.error) {
      showToast(`The model failed to load on the server: ${info.error}`, { sticky: true });
      statusPollTimer = setTimeout(pollStatus, 10000);
    } else {
      if (loadingToastActive || playbackState === 'loading' || !toastEl.classList.contains('showing')) {
        showToast(describeStage(info), { sticky: true });
        loadingToastActive = true;
      }
      statusPollTimer = setTimeout(pollStatus, 2000);
    }
  }

  // ---------------------------------------------------------------------------
  // Model picker: switch between MRT2 Small and Base on the same GPU
  // ---------------------------------------------------------------------------

  function shortModelName(name) {
    return name === 'mrt2_base' ? 'MRT2 Base' : 'MRT2 Small';
  }

  function renderModelSelect() {
    const models = serverInfo && serverInfo.models ? Object.keys(serverInfo.models) : [];
    if (desiredModel && models.length && !models.includes(desiredModel)) desiredModel = null;
    if (models.length < 2) {
      modelSelect.classList.add('hidden');
      return;
    }
    if ([...modelSelect.options].map((o) => o.value).join() !== models.join()) {
      modelSelect.replaceChildren();
      for (const name of models) {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = MODEL_LABELS[name] || name;
        modelSelect.appendChild(opt);
      }
    }
    modelSelect.value = desiredModel || activeModel || serverInfo.default_model;
    modelSelect.classList.remove('hidden');
  }

  function setActiveModel(name) {
    if (name === activeModel) return;
    activeModel = name;
    renderModelSelect();
    renderStatus();
  }

  async function pollModelStatus() {
    clearTimeout(modelPollTimer);
    modelPollTimer = null;
    const wanted = desiredModel;
    if (!wanted || sleeping) return;
    try {
      const resp = await fetch('/api/status', { headers: authHeaders(), cache: 'no-store' });
      if (resp.ok) {
        const info = await resp.json();
        serverInfo = { ...serverInfo, ...info };
        const status = info.models && info.models[wanted];
        if (status && status.ready) {
          if (wanted !== activeModel && !(playbackState === 'playing' || playbackState === 'loading')) {
            setActiveModel(wanted); // Paused: the server switches without telemetry.
          }
          if (loadingToastActive) hideToast();
          showToast(`${shortModelName(wanted)} is ready.`);
          return;
        }
        if (status && status.error) {
          showToast(`Could not load ${shortModelName(wanted)}: ${status.error}`);
          desiredModel = activeModel;
          renderModelSelect();
          return;
        }
        if (status) {
          const stage = status.stage && status.stage !== 'queued' ? status.stage : 'Starting';
          showToast(
            `Loading ${shortModelName(wanted)} on the GPU: ${stage}… ` +
            `(${Math.round(status.loading_seconds || 0)}s, about a minute the first time). ` +
            `Music keeps playing on ${shortModelName(activeModel || serverInfo.default_model)}.`,
            { sticky: true },
          );
          loadingToastActive = true;
        }
      }
    } catch (_e) {
      // Retry below.
    }
    modelPollTimer = setTimeout(pollModelStatus, 2000);
  }

  modelSelect.addEventListener('change', () => {
    desiredModel = modelSelect.value;
    writeCookie(MODEL_COOKIE, desiredModel, 365 * 24 * 3600);
    sendControl({ type: 'model', model: desiredModel });
    const status = serverInfo && serverInfo.models && serverInfo.models[desiredModel];
    if (status && status.ready) {
      if (!(playbackState === 'playing' || playbackState === 'loading')) setActiveModel(desiredModel);
      return;
    }
    pollModelStatus();
  });

  // ---------------------------------------------------------------------------
  // Access token (only when the server sets APP_ACCESS_TOKEN)
  // ---------------------------------------------------------------------------

  function showAuthModal() {
    authModal.classList.remove('modal-hidden');
    authInput.focus();
  }

  authForm.addEventListener('submit', (ev) => {
    ev.preventDefault();
    accessToken = authInput.value.trim();
    // Session cookie (gone when the browser closes) so the bundled Lyria apps
    // under /apps/ can authenticate their WebSockets too.
    document.cookie = `mrt_access_token=${encodeURIComponent(accessToken)}; path=/; samesite=strict`;
    authInput.value = '';
    authModal.classList.add('modal-hidden');
    pollStatus();
  });

  // ---------------------------------------------------------------------------
  // MIDI CC control (Web MIDI API)
  // ---------------------------------------------------------------------------

  function renderLearnMode() {
    for (const view of views.values()) {
      const learning = view.prompt.id === learnPromptId;
      view.root.classList.toggle('learn-mode', learning);
      view.cc.textContent = learning ? 'Learn' : `CC:${view.prompt.cc}`;
    }
  }

  function refreshMidiInputs() {
    const inputs = midiAccess ? [...midiAccess.inputs.values()] : [];
    midiSelect.replaceChildren();
    if (inputs.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No devices found';
      midiSelect.appendChild(opt);
      activeMidiInputId = null;
      return;
    }
    if (!inputs.some((i) => i.id === activeMidiInputId)) activeMidiInputId = inputs[0].id;
    for (const input of inputs) {
      const opt = document.createElement('option');
      opt.value = input.id;
      opt.textContent = input.name || input.id;
      midiSelect.appendChild(opt);
      input.onmidimessage = onMidiMessage;
    }
    midiSelect.value = activeMidiInputId;
  }

  function onMidiMessage(event) {
    if (event.currentTarget && event.currentTarget.id !== activeMidiInputId) return;
    const data = event.data;
    if (!data || data.length < 3) return;
    if ((data[0] & 0xf0) !== 0xb0) return; // Control Change only.
    const cc = data[1];
    const value = data[2];
    if (learnPromptId) {
      const prompt = prompts.find((p) => p.id === learnPromptId);
      if (prompt) prompt.cc = cc;
      learnPromptId = null;
      renderLearnMode();
      return;
    }
    for (const prompt of prompts) {
      if (prompt.cc === cc) setWeight(prompt, (value / 127) * MAX_WEIGHT);
    }
  }

  midiBtn.addEventListener('click', async () => {
    showMidi = !showMidi;
    midiBtn.classList.toggle('active', showMidi);
    appEl.classList.toggle('show-cc', showMidi);
    midiSelect.classList.toggle('invisible', !showMidi);
    if (!showMidi) {
      learnPromptId = null;
      renderLearnMode();
      return;
    }
    if (!midiAccess) {
      if (!navigator.requestMIDIAccess) {
        showToast('Web MIDI is not supported in this browser.');
        return;
      }
      try {
        midiAccess = await navigator.requestMIDIAccess({ sysex: false });
        midiAccess.onstatechange = refreshMidiInputs;
      } catch (_e) {
        showToast('MIDI access was denied.');
        return;
      }
    }
    refreshMidiInputs();
  });

  midiSelect.addEventListener('change', () => {
    activeMidiInputId = midiSelect.value || null;
  });

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------

  renderPrompts();
  setPlaybackState('stopped');
  requestAnimationFrame(animate);
  pollStatus();
})();
