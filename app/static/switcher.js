/**
 * App + model switcher shown on every page served by the MRT2 server: our
 * PromptDJ MIDI (/) and the Lyria RealTime demo apps (/apps/<name>/).
 *
 * Self-contained (Shadow DOM, external stylesheet) so it works under the
 * strict Content-Security-Policy and never clashes with an app's own styles.
 */
(() => {
  if (window.top !== window || document.querySelector('mrt2-switcher')) return;

  const APPS = [
    { path: '/', name: 'PromptDJ MIDI', note: 'Magenta RT edition', short: 'PromptDJ MIDI · MRT' },
    { path: '/apps/promptdj/', name: 'PromptDJ', note: 'text prompts + settings' },
    { path: '/apps/promptdj-midi/', name: 'PromptDJ MIDI', note: 'original Lyria app', short: 'PromptDJ MIDI · original' },
    { path: '/apps/prompt-dj-kaoss/', name: 'Prompt DJ Kaoss', note: 'XY pad' },
    { path: '/apps/lyria-snake/', name: 'Lyria Snake', note: 'game' },
  ];
  const MODEL_LABELS = { mrt2_small: 'MRT2 Small (fast)', mrt2_base: 'MRT2 Base (hi-fi)' };
  const MODEL_COOKIE = 'mrt_model';
  const here = location.pathname.endsWith('/') ? location.pathname : `${location.pathname}/`;
  const current = APPS.find((a) => a.path === here) || APPS[0];
  // Our own UI has a model picker built in; the Lyria apps get one here.
  const showModels = current.path !== '/';

  const host = document.createElement('mrt2-switcher');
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
  const select = el('select', { 'aria-label': 'MRT2 model' });
  const modelRow = el('label', { class: 'model hidden' }, [el('span', {}, ['Model']), select]);
  const panel = el('div', { class: 'panel hidden', role: 'menu', 'aria-label': 'Apps' }, [
    el('div', { class: 'title' }, ['Magenta RealTime apps']),
    nav,
    modelRow,
    el('div', { class: 'foot' }, ['Self-hosted Magenta RealTime 2 · Lyria RealTime-compatible API']),
  ]);
  const toast = el('div', { class: 'toast hidden', role: 'status', 'aria-live': 'polite' });
  const label = el('span', { class: 'label' });
  const icon = el('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, [
    el('path', { d: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' }, [], SVG),
  ], SVG);
  const pill = el('button', {
    class: 'pill', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    title: 'Switch app or model',
  }, [icon, label]);
  root.append(
    el('link', { rel: 'stylesheet', href: '/static/switcher.css' }),
    el('div', { class: 'wrap' }, [panel, toast, pill]),
  );
  label.textContent = current.short || current.name;
  // Show the name briefly, then shrink to an icon so it never covers the app.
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

  async function initModels(info) {
    if (!showModels || !info) return;
    const models = info.models ? Object.keys(info.models) : [];
    if (models.length < 2) return;
    for (const name of models) {
      const opt = document.createElement('option');
      opt.value = name;
      opt.textContent = MODEL_LABELS[name] || name;
      select.appendChild(opt);
    }
    const chosen = readCookie(MODEL_COOKIE);
    select.value = models.includes(chosen) ? chosen : info.default_model;
    modelRow.classList.remove('hidden');
  }

  /** Cold start (GPU scaled to zero): say why the app is waiting. */
  async function watchWarmup(info, shown = false) {
    if (!showModels) return; // Our own UI shows warm-up progress itself.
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
    initModels(info);
    watchWarmup(info);
  }

  function mount() {
    document.body.appendChild(host);
    init();
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount);
})();
