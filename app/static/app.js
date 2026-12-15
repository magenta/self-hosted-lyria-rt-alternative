/**
 * Prompt DJ frontend for Magenta RealTime 2 (MRT2).
 *
 * Security notes:
 * - Zero innerHTML / outerHTML / document.write usage; all DOM elements and
 *   SVG rotary dials are constructed via createElement / createElementNS.
 * - Optional access token is kept strictly in memory (never localStorage).
 */
(() => {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const MAX_PADS = 12;

  const PALETTE = [
    { color: '#ff5ea8', glow: 'rgba(255, 94, 168, 0.48)' },
    { color: '#5b8cff', glow: 'rgba(91, 140, 255, 0.50)' },
    { color: '#2dd4bf', glow: 'rgba(45, 212, 191, 0.48)' },
    { color: '#f59e0b', glow: 'rgba(245, 158, 11, 0.46)' },
    { color: '#a78bfa', glow: 'rgba(167, 139, 250, 0.48)' },
    { color: '#38bdf8', glow: 'rgba(56, 189, 248, 0.48)' },
    { color: '#fb7185', glow: 'rgba(251, 113, 133, 0.48)' },
    { color: '#34d399', glow: 'rgba(52, 211, 153, 0.48)' },
  ];

  const DEFAULT_PADS = [
    { text: 'Bossa Nova acoustic guitar', weight: 1.0 },
    { text: 'Chillwave warm analog synths', weight: 0.6 },
    { text: 'Minimal techno deep bass', weight: 0.0 },
    { text: 'Lush ambient strings', weight: 0.0 },
    { text: 'Funky slap bass and drums', weight: 0.0 },
    { text: 'Lo-fi hip hop dusty Rhodes', weight: 0.0 },
    { text: 'Uplifting jazz piano trio', weight: 0.0 },
    { text: 'Dreamy shoegaze electric guitar', weight: 0.0 },
  ];

  let nextPadId = 1;
  const pads = DEFAULT_PADS.map((p, idx) => ({
    id: nextPadId++,
    text: p.text,
    weight: p.weight,
    palette: PALETTE[idx % PALETTE.length],
  }));

  // Runtime state
  let audioCtx = null;
  let workletNode = null;
  let gainNode = null;
  let analyserNode = null;
  let playing = false;
  let sampleRate = 48000;

  let transportMode = 'disconnected'; // 'ws' | 'http' | 'disconnected'
  let ws = null;
  let httpSessionId = null;
  let httpAbortCtrl = null;
  let reconnectTimer = null;
  let promptDebounceTimer = null;
  let accessToken = null; // Strictly in-memory

  // DOM references
  const padGrid = document.getElementById('pad-grid');
  const playBtn = document.getElementById('play-btn');
  const playBtnLabel = document.getElementById('play-btn-label');
  const resetBtn = document.getElementById('reset-btn');
  const clearBtn = document.getElementById('clear-btn');
  const addPadBtn = document.getElementById('add-pad-btn');
  const volumeSlider = document.getElementById('volume-slider');
  const visualizerCanvas = document.getElementById('visualizer');
  const statusBanner = document.getElementById('status-banner');
  const connBadge = document.getElementById('conn-badge');
  const modelBadge = document.getElementById('model-badge');
  const gpuBadge = document.getElementById('gpu-badge');
  const rtfBadge = document.getElementById('rtf-badge');
  const bufBadge = document.getElementById('buf-badge');
  const perfDetail = document.getElementById('perf-detail');
  const authModal = document.getElementById('auth-modal');
  const authForm = document.getElementById('auth-form');
  const authInput = document.getElementById('auth-input');

  function setBanner(message, isError = false) {
    if (!message) {
      statusBanner.className = 'banner banner-hidden';
      statusBanner.textContent = '';
      return;
    }
    statusBanner.className = isError ? 'banner banner-error' : 'banner';
    statusBanner.textContent = message;
  }

  function setPill(el, text, tone) {
    el.textContent = text;
    el.className = `pill pill-${tone}`;
  }

  function authHeaders() {
    const h = { 'Content-Type': 'application/json' };
    if (accessToken) {
      h['Authorization'] = `Bearer ${accessToken}`;
    }
    return h;
  }

  function updateServerMetadata(info) {
    if (!info) return;
    if (info.sample_rate) sampleRate = info.sample_rate;
    const sizeLabel = info.model_size === 'mrt2_base'
      ? 'MRT2 Base (2.4B)'
      : 'MRT2 Small (230M)';
    setPill(modelBadge, info.mock_mode ? `${sizeLabel} [Mock]` : sizeLabel, 'info');
    if (info.device) {
      setPill(gpuBadge, info.device, 'muted');
    }
    if (typeof info.warmup_rtf === 'number') {
      updateRtfDisplay(info.warmup_rtf, info.warmup_ms_per_frame);
    }
    if (info.chunk_ms) {
      perfDetail.textContent =
        `${sampleRate / 1000} kHz Stereo · ${info.chunk_frames}×40ms (${info.chunk_ms} ms chunks)`;
    }
  }

  function updateRtfDisplay(rtf, msPerFrame) {
    const tone = rtf < 0.85 ? 'ok' : (rtf <= 1.0 ? 'warn' : 'err');
    const msPart = typeof msPerFrame === 'number' ? ` (${msPerFrame.toFixed(1)} ms/f)` : '';
    setPill(rtfBadge, `RTF: ${rtf.toFixed(2)}×${msPart}`, tone);
  }

  // ---------------------------------------------------------------------------
  // Audio Engine (Web Audio API + Lock-Free AudioWorklet)
  // ---------------------------------------------------------------------------

  async function ensureAudioReady() {
    if (!audioCtx) {
      audioCtx = new AudioContext({
        sampleRate,
        latencyHint: 'interactive',
      });
      await audioCtx.audioWorklet.addModule('/static/audio-worklet.js');
      workletNode = new AudioWorkletNode(audioCtx, 'pcm-stream-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        processorOptions: { sampleRate },
      });
      gainNode = audioCtx.createGain();
      gainNode.gain.value = parseFloat(volumeSlider.value);

      analyserNode = audioCtx.createAnalyser();
      analyserNode.fftSize = 256;

      workletNode.connect(gainNode);
      gainNode.connect(analyserNode);
      analyserNode.connect(audioCtx.destination);

      workletNode.port.onmessage = (event) => {
        const msg = event.data;
        if (msg && msg.type === 'stats') {
          const tone = msg.bufferedMs >= 160 ? 'ok' : (playing ? 'warn' : 'muted');
          setPill(bufBadge, `Buf: ${msg.bufferedMs} ms`, tone);
        }
      };
    }
    if (audioCtx.state === 'suspended') {
      await audioCtx.resume();
    }
  }

  function pushPcmBuffer(arrayBuffer) {
    if (!workletNode) return;
    workletNode.port.postMessage({ type: 'pcm16', buffer: arrayBuffer }, [arrayBuffer]);
  }

  // ---------------------------------------------------------------------------
  // Transport Layer: Primary Binary WebSocket + Automatic HTTP Fallback
  // ---------------------------------------------------------------------------

  function activePromptPayload() {
    return pads
      .filter((p) => p.text.trim().length > 0 && p.weight > 0.005)
      .map((p) => ({ text: p.text.trim(), weight: Number(p.weight.toFixed(2)) }));
  }

  async function sendControl(msg) {
    if (transportMode === 'ws' && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return;
    }
    if (transportMode === 'http' && httpSessionId) {
      try {
        await fetch(`/api/session/${encodeURIComponent(httpSessionId)}/control`, {
          method: 'POST',
          headers: authHeaders(),
          body: JSON.stringify(msg),
        });
      } catch (_err) {
        setBanner('Control update failed — retrying connection...', true);
      }
    }
  }

  function schedulePromptSync() {
    if (promptDebounceTimer) clearTimeout(promptDebounceTimer);
    promptDebounceTimer = setTimeout(() => {
      sendControl({ type: 'prompts', prompts: activePromptPayload() });
    }, 60);
  }

  function connectWebSocket() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    setPill(connBadge, 'Connecting...', 'warn');

    let opened = false;
    const socket = new WebSocket(wsUrl);
    socket.binaryType = 'arraybuffer';
    ws = socket;

    const fallbackTimer = setTimeout(() => {
      if (!opened) {
        try { socket.close(); } catch (_e) {}
        connectHttpFallback();
      }
    }, 4500);

    socket.onopen = () => {
      opened = true;
      clearTimeout(fallbackTimer);
      transportMode = 'ws';
      setPill(connBadge, 'Live · WS', 'ok');
      setBanner('');
      if (accessToken) {
        socket.send(JSON.stringify({ type: 'auth', token: accessToken }));
      }
      socket.send(JSON.stringify({ type: 'prompts', prompts: activePromptPayload() }));
      if (playing) {
        socket.send(JSON.stringify({ type: 'play' }));
      }
    };

    socket.onmessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        pushPcmBuffer(event.data);
        return;
      }
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'ready') {
          updateServerMetadata(msg);
        } else if (msg.type === 'telemetry') {
          updateRtfDisplay(msg.rtf, msg.ms_per_frame);
        } else if (msg.type === 'error') {
          if (msg.message === 'Unauthorized') {
            showAuthModal();
          } else {
            setBanner(msg.message, true);
          }
        }
      } catch (_e) {
        // Ignore malformed frame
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
      if (ev.code === 1008 && ev.reason === 'Unauthorized') {
        showAuthModal();
        return;
      }
      setPill(connBadge, 'Reconnecting...', 'warn');
      reconnectTimer = setTimeout(connectWebSocket, 1500);
    };
  }

  async function connectHttpFallback() {
    if (transportMode === 'http') return;
    setPill(connBadge, 'Connecting HTTP...', 'warn');
    try {
      const resp = await fetch('/api/session', {
        method: 'POST',
        headers: authHeaders(),
      });
      if (resp.status === 401) {
        showAuthModal();
        return;
      }
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const data = await resp.json();
      httpSessionId = data.session_id;
      transportMode = 'http';
      setPill(connBadge, 'Live · HTTP', 'ok');
      setBanner('Connected via HTTP streaming fallback (Colab/proxy compatible).');

      await sendControl({ type: 'prompts', prompts: activePromptPayload() });
      if (playing) {
        await sendControl({ type: 'play' });
      }
      pumpHttpStream(httpSessionId);
    } catch (_err) {
      transportMode = 'disconnected';
      setPill(connBadge, 'Offline', 'err');
      setBanner('Could not reach server. Retrying...', true);
      reconnectTimer = setTimeout(connectWebSocket, 2500);
    }
  }

  function decodeBase64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes.buffer;
  }

  async function pumpHttpStream(sid) {
    if (httpAbortCtrl) httpAbortCtrl.abort();
    httpAbortCtrl = new AbortController();
    try {
      const resp = await fetch(`/api/stream/${encodeURIComponent(sid)}`, {
        headers: authHeaders(),
        signal: httpAbortCtrl.signal,
      });
      if (!resp.ok || !resp.body) {
        throw new Error(`Stream HTTP ${resp.status}`);
      }
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let carry = '';
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        carry += decoder.decode(value, { stream: true });
        const lines = carry.split('\n');
        carry = lines.pop() || '';
        for (const line of lines) {
          if (!line.trim()) continue;
          const chunk = JSON.parse(line);
          if (chunk.pcm_b64) {
            pushPcmBuffer(decodeBase64ToArrayBuffer(chunk.pcm_b64));
          }
          if (typeof chunk.rtf === 'number') {
            updateRtfDisplay(chunk.rtf, chunk.ms_per_frame);
          }
        }
      }
    } catch (_err) {
      if (transportMode === 'http') {
        transportMode = 'disconnected';
        setPill(connBadge, 'Reconnecting...', 'warn');
        reconnectTimer = setTimeout(connectWebSocket, 2000);
      }
    }
  }

  async function fetchInitialStatus() {
    try {
      const resp = await fetch('/api/status', { headers: authHeaders() });
      if (resp.status === 401) {
        showAuthModal();
        return false;
      }
      if (resp.ok) {
        const info = await resp.json();
        updateServerMetadata(info);
        return true;
      }
    } catch (_err) {
      // Server may still be warming up
    }
    return true;
  }

  function showAuthModal() {
    authModal.classList.remove('modal-hidden');
    authInput.focus();
  }

  authForm.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    accessToken = authInput.value.trim();
    authInput.value = '';
    authModal.classList.add('modal-hidden');
    const ok = await fetchInitialStatus();
    if (ok) connectWebSocket();
  });

  // ---------------------------------------------------------------------------
  // Prompt DJ Pad Grid & SVG Rotary Knob Renderer (100% XSS-Safe DOM)
  // ---------------------------------------------------------------------------

  const ARC_RADIUS = 40;
  const ARC_CIRCUMFERENCE = 2 * Math.PI * ARC_RADIUS;
  const ARC_SPAN = 0.75; // 270 degree dial sweep

  function updatePadVisual(pad, dom) {
    const norm = Math.max(0, Math.min(1, pad.weight / 2.0));
    const dashLen = ARC_CIRCUMFERENCE * ARC_SPAN * norm;
    dom.arcFg.setAttribute('stroke-dasharray', `${dashLen.toFixed(2)} ${ARC_CIRCUMFERENCE.toFixed(2)}`);
    dom.valLabel.textContent = pad.weight.toFixed(2);
    dom.slider.value = pad.weight.toFixed(2);

    if (pad.weight > 0.005) {
      dom.card.classList.add('active');
      dom.card.style.setProperty('--pad-color', pad.palette.color);
      dom.card.style.setProperty('--pad-glow', pad.palette.glow);
      dom.dot.setAttribute('opacity', '1');
    } else {
      dom.card.classList.remove('active');
      dom.dot.setAttribute('opacity', '0.25');
    }

    // Position indicator dot along the 270-degree dial arc (starts at 135 deg)
    const angleDeg = 135 + norm * 270;
    const rad = (angleDeg * Math.PI) / 180;
    const dx = 54 + 31 * Math.cos(rad);
    const dy = 54 + 31 * Math.sin(rad);
    dom.dot.setAttribute('cx', dx.toFixed(1));
    dom.dot.setAttribute('cy', dy.toFixed(1));
  }

  function createKnobSvg(color) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 108 108');
    svg.setAttribute('class', 'knob-svg');
    svg.setAttribute('aria-hidden', 'true');

    const bgCircle = document.createElementNS(SVG_NS, 'circle');
    bgCircle.setAttribute('cx', '54');
    bgCircle.setAttribute('cy', '54');
    bgCircle.setAttribute('r', '34');
    bgCircle.setAttribute('fill', '#101420');
    bgCircle.setAttribute('stroke', '#2a334a');
    bgCircle.setAttribute('stroke-width', '1.5');
    svg.appendChild(bgCircle);

    const track = document.createElementNS(SVG_NS, 'circle');
    track.setAttribute('cx', '54');
    track.setAttribute('cy', '54');
    track.setAttribute('r', String(ARC_RADIUS));
    track.setAttribute('fill', 'none');
    track.setAttribute('stroke', '#252d42');
    track.setAttribute('stroke-width', '6');
    track.setAttribute('stroke-linecap', 'round');
    track.setAttribute(
      'stroke-dasharray',
      `${(ARC_CIRCUMFERENCE * ARC_SPAN).toFixed(2)} ${ARC_CIRCUMFERENCE.toFixed(2)}`
    );
    track.setAttribute('transform', 'rotate(135 54 54)');
    svg.appendChild(track);

    const arcFg = document.createElementNS(SVG_NS, 'circle');
    arcFg.setAttribute('cx', '54');
    arcFg.setAttribute('cy', '54');
    arcFg.setAttribute('r', String(ARC_RADIUS));
    arcFg.setAttribute('fill', 'none');
    arcFg.setAttribute('stroke', color);
    arcFg.setAttribute('stroke-width', '6');
    arcFg.setAttribute('stroke-linecap', 'round');
    arcFg.setAttribute('transform', 'rotate(135 54 54)');
    svg.appendChild(arcFg);

    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('r', '4');
    dot.setAttribute('fill', color);
    svg.appendChild(dot);

    return { svg, arcFg, dot };
  }

  function renderPads() {
    padGrid.replaceChildren();

    pads.forEach((pad) => {
      const card = document.createElement('div');
      card.className = 'pad';

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'pad-remove';
      removeBtn.setAttribute('aria-label', 'Remove prompt pad');
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', () => {
        const idx = pads.findIndex((p) => p.id === pad.id);
        if (idx >= 0) {
          pads.splice(idx, 1);
          renderPads();
          schedulePromptSync();
        }
      });
      card.appendChild(removeBtn);

      const knobWrap = document.createElement('div');
      knobWrap.className = 'knob-wrap';
      knobWrap.title = 'Drag up/down to adjust weight, double-click to toggle';

      const { svg, arcFg, dot } = createKnobSvg(pad.palette.color);
      knobWrap.appendChild(svg);

      const center = document.createElement('div');
      center.className = 'knob-center';
      const valLabel = document.createElement('span');
      valLabel.className = 'knob-val';
      const hint = document.createElement('span');
      hint.className = 'knob-hint';
      hint.textContent = 'weight';
      center.appendChild(valLabel);
      center.appendChild(hint);
      knobWrap.appendChild(center);
      card.appendChild(knobWrap);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'pad-slider';
      slider.min = '0';
      slider.max = '2';
      slider.step = '0.05';
      slider.setAttribute('aria-label', `Weight for ${pad.text}`);
      card.appendChild(slider);

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'pad-input';
      input.maxLength = 160;
      input.placeholder = 'Enter musical style...';
      input.value = pad.text;
      card.appendChild(input);

      const dom = { card, arcFg, dot, valLabel, slider };
      updatePadVisual(pad, dom);

      const applyWeight = (w) => {
        pad.weight = Math.max(0, Math.min(2, Math.round(w * 20) / 20));
        updatePadVisual(pad, dom);
        schedulePromptSync();
      };

      // Vertical drag interaction on the rotary dial
      let dragStartY = 0;
      let dragStartWeight = 0;
      knobWrap.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        knobWrap.setPointerCapture(ev.pointerId);
        dragStartY = ev.clientY;
        dragStartWeight = pad.weight;
      });
      knobWrap.addEventListener('pointermove', (ev) => {
        if (!knobWrap.hasPointerCapture(ev.pointerId)) return;
        const dy = dragStartY - ev.clientY;
        applyWeight(dragStartWeight + dy / 90.0);
      });
      knobWrap.addEventListener('dblclick', () => {
        applyWeight(pad.weight > 0.05 ? 0.0 : 1.0);
      });
      knobWrap.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const delta = ev.deltaY < 0 ? 0.1 : -0.1;
        applyWeight(pad.weight + delta);
      }, { passive: false });

      slider.addEventListener('input', () => {
        applyWeight(parseFloat(slider.value));
      });

      input.addEventListener('input', () => {
        pad.text = input.value;
        schedulePromptSync();
      });

      padGrid.appendChild(card);
    });

    addPadBtn.disabled = pads.length >= MAX_PADS;
  }

  // ---------------------------------------------------------------------------
  // Transport Controls & Live Spectrum Visualizer
  // ---------------------------------------------------------------------------

  playBtn.addEventListener('click', async () => {
    await ensureAudioReady();
    playing = !playing;
    if (playing) {
      if (activePromptPayload().length === 0 && pads.length > 0) {
        pads[0].weight = 1.0;
        renderPads();
      }
      playBtn.classList.add('playing');
      playBtnLabel.textContent = 'Pause';
      workletNode.port.postMessage({ type: 'play' });
      await sendControl({ type: 'prompts', prompts: activePromptPayload() });
      await sendControl({ type: 'play' });
    } else {
      playBtn.classList.remove('playing');
      playBtnLabel.textContent = 'Play';
      workletNode.port.postMessage({ type: 'pause' });
      await sendControl({ type: 'pause' });
    }
  });

  resetBtn.addEventListener('click', async () => {
    if (workletNode) {
      workletNode.port.postMessage({ type: 'reset' });
    }
    await sendControl({ type: 'reset' });
  });

  clearBtn.addEventListener('click', () => {
    pads.forEach((p) => { p.weight = 0.0; });
    renderPads();
    schedulePromptSync();
  });

  addPadBtn.addEventListener('click', () => {
    if (pads.length >= MAX_PADS) return;
    const idx = pads.length;
    pads.push({
      id: nextPadId++,
      text: 'New musical style',
      weight: 0.0,
      palette: PALETTE[idx % PALETTE.length],
    });
    renderPads();
  });

  volumeSlider.addEventListener('input', () => {
    if (gainNode && audioCtx) {
      gainNode.gain.setTargetAtTime(parseFloat(volumeSlider.value), audioCtx.currentTime, 0.02);
    }
  });

  function drawVisualizer() {
    requestAnimationFrame(drawVisualizer);
    const ctx = visualizerCanvas.getContext('2d');
    const w = visualizerCanvas.width;
    const h = visualizerCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = 28;
    const barW = (w - 16) / bars;
    let bins = null;
    if (analyserNode && playing) {
      bins = new Uint8Array(analyserNode.frequencyBinCount);
      analyserNode.getByteFrequencyData(bins);
    }

    for (let i = 0; i < bars; i++) {
      const mag = bins ? (bins[i * 2] / 255.0) : 0.04;
      const bh = Math.max(3, mag * (h - 10));
      const x = 8 + i * barW + 1;
      const y = (h - bh) / 2;
      ctx.fillStyle = playing ? '#2dd4bf' : '#334155';
      ctx.fillRect(x, y, Math.max(2, barW - 3), bh);
    }
  }

  // Boot
  renderPads();
  drawVisualizer();
  fetchInitialStatus().then((ok) => {
    if (ok) connectWebSocket();
  });
})();
