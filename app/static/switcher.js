/**
 * Shared app bar on every page served by the MRT2 server: an app switcher
 * (PromptDJ MIDI at / and the Lyria RealTime demo apps at /apps/<name>/) and
 * the MRT2 model picker.
 *
 * Self-contained (Shadow DOM, external stylesheet) so it works under the
 * strict Content-Security-Policy and never clashes with an app's own styles.
 *
 * Model changes: on the Lyria apps the bar asks the server to switch this
 * browser's sessions (POST /api/model). The page at / registers
 * `window.mrt2ModelHandler` to switch over its own stream instead, and keeps
 * the picker in sync with `mrt2:models` events.
 */
(() => {
  if (window.top !== window || document.querySelector('mrt2-switcher')) return;

  const APPS = [
    { path: '/', name: 'PromptDJ MIDI', note: 'knobs + MIDI controllers' },
    { path: '/apps/promptdj/', name: 'PromptDJ', note: 'text prompts + settings' },
    { path: '/apps/prompt-dj-kaoss/', name: 'Prompt DJ Kaoss', note: 'XY pad' },
    { path: '/apps/lyria-snake/', name: 'Lyria Snake', note: 'game' },
  ];
  const MODEL_LABELS = { mrt2_small: 'MRT2 Small (fast)', mrt2_base: 'MRT2 Base (hi-fi)' };
  const MODEL_COOKIE = 'mrt_model';
  const here = location.pathname.endsWith('/') ? location.pathname : `${location.pathname}/`;
  const current = APPS.find((a) => a.path === here) || APPS[0];
  const isMainUi = current.path === '/'; // Shows its own warm-up progress.

  const host = document.createElement('mrt2-switcher');
  host.dataset.app = current.path.split('/').filter(Boolean).pop() || 'main';
  const root = host.attachShadow({ mode: 'open' });

  /** Tiny DOM builder (no innerHTML anywhere). */
  function el(tag, attrs = {}, children = [], ns = null) {
    const node = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    for (const child of children) node.append(child);
    return node;
  }
  const SVG = 'http://www.w3.org/2000/svg';

  const nav = el('nav', { class: 'apps' });
  const panel = el('div', { class: 'panel hidden', role: 'menu', 'aria-label': 'Apps' }, [
    el('div', { class: 'title' }, ['Magenta RealTime apps']),
    nav,
    el('div', { class: 'foot' }, ['Self-hosted Magenta RealTime 2 · Lyria RealTime-compatible API']),
  ]);
  const toast = el('div', { class: 'toast hidden', role: 'status', 'aria-live': 'polite' });
  const label = el('span', { class: 'label' });
  const icon = el('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
    el('path', { d: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' }, [], SVG),
  ], SVG);
  const pill = el('button', {
    class: 'pill', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    title: 'Switch app',
  }, [icon, label]);
  const select = el('select', {
    class: 'model-select hidden', 'aria-label': 'Magenta RealTime 2 model',
    title: 'Magenta RealTime 2 model',
  });
  root.append(
    el('link', { rel: 'stylesheet', href: '/static/switcher.css' }),
    el('div', { class: 'wrap' }, [panel, toast, el('div', { class: 'bar' }, [pill, select])]),
  );
  label.textContent = current.name;
  // Show the app name briefly, then shrink to an icon so it never covers the app.
  setTimeout(() => pill.classList.add('collapsed'), 4000);

  for (const app of APPS) {
    const a = document.createElement('a');
    a.href = app.path;
    a.setAttribute('role', 'menuitem');
    if (app === current) a.setAttribute('aria-current', 'page');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = app.name;
    const note = document.createElement('span');
    note.className = 'note';
    note.textContent = app.note;
    a.append(name, note);
    nav.appendChild(a);
  }

  function setOpen(open) {
    panel.classList.toggle('hidden', !open);
    pill.setAttribute('aria-expanded', String(open));
  }
  pill.addEventListener('click', () => setOpen(panel.classList.contains('hidden')));
  document.addEventListener('click', (ev) => {
    if (!ev.composedPath().includes(host)) setOpen(false);
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') setOpen(false);
  });

  let toastTimer = null;
  function showToast(text, sticky = false) {
    clearTimeout(toastTimer);
    toast.textContent = text;
    toast.classList.remove('hidden');
    if (!sticky) toastTimer = setTimeout(() => toast.classList.add('hidden'), 5000);
  }

  function readCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  }

  function writeCookie(name, value) {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=31536000; samesite=lax`;
  }

  /** Fill the picker; it stays hidden unless the server offers several models. */
  function renderModels(models, value) {
    if (!models || models.length < 2) {
      select.classList.add('hidden');
      return;
    }
    if ([...select.options].map((o) => o.value).join() !== models.join()) {
      select.replaceChildren(...models.map((name) => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = MODEL_LABELS[name] || name;
        return opt;
      }));
    }
    if (value && models.includes(value)) select.value = value;
    select.classList.remove('hidden');
  }

  // The page at / reports its models and choice (it may need an access token
  // to read /api/status, which this script doesn't have).
  window.addEventListener('mrt2:models', (ev) => {
    const detail = ev.detail || {};
    renderModels(detail.models, detail.value);
  });

  const shortName = (m) => (MODEL_LABELS[m] || m).replace(/ \(.*\)$/, '');
  let pollTimer = null;

  async function fetchStatus() {
    const resp = await fetch('/api/status', { cache: 'no-store' });
    return resp.ok ? resp.json() : null;
  }

  async function watchModel(name) {
    clearTimeout(pollTimer);
    try {
      const info = await fetchStatus();
      const status = info && info.models && info.models[name];
      if (status && status.ready) {
        showToast(`${shortName(name)} is ready. New audio uses it.`);
        return;
      }
      if (status && status.error) {
        showToast(`Could not load ${shortName(name)}: ${status.error}`);
        return;
      }
      if (status) {
        const stage = status.stage && status.stage !== 'queued' ? status.stage : 'Starting';
        showToast(
          `Loading ${shortName(name)}: ${stage}… (${Math.round(status.loading_seconds || 0)}s, ` +
          'about a minute the first time). Music keeps playing meanwhile.',
          true,
        );
      }
    } catch (_e) {
      // Retry below.
    }
    pollTimer = setTimeout(() => watchModel(name), 2000);
  }

  select.addEventListener('change', async () => {
    const name = select.value;
    writeCookie(MODEL_COOKIE, name);
    if (typeof window.mrt2ModelHandler === 'function') {
      window.mrt2ModelHandler(name); // The page switches its own stream.
      return;
    }
    try {
      const resp = await fetch('/api/model', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: name }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      watchModel(name);
    } catch (err) {
      showToast(`Could not switch model: ${err.message}`);
    }
  });

  /** Cold start (GPU scaled to zero): say why the app is waiting. */
  async function watchWarmup(info, shown = false) {
    if (isMainUi) return;
    if (info && info.ready) {
      if (shown) showToast('Magenta RealTime 2 is ready. Press play.');
      return;
    }
    if (info && info.error) {
      showToast(`The model failed to load: ${info.error}`, true);
      return;
    }
    const stage = info && info.stage && info.stage !== 'queued' ? info.stage : 'Starting';
    const secs = info ? Math.round(info.loading_seconds || 0) : 0;
    showToast(
      `Warming up Magenta RealTime 2 on the GPU: ${stage}… (${secs}s, about a minute ` +
      'after the server scales up). The app starts playing once it is ready.',
      true,
    );
    setTimeout(async () => watchWarmup(await fetchStatus().catch(() => null), true), 2000);
  }

  async function init() {
    let info = null;
    try {
      info = await fetchStatus();
    } catch (_e) {
      return; // Status unavailable (e.g. auth required): stay minimal.
    }
    if (info && info.models && !select.options.length) {
      const models = Object.keys(info.models);
      const chosen = readCookie(MODEL_COOKIE);
      renderModels(models, models.includes(chosen) ? chosen : info.default_model);
    }
    watchWarmup(info);
  }

  function mount() {
    document.body.appendChild(host);
    init();
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
