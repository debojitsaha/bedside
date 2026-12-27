// Bedside landing page: the screen gallery (real app screens from the web
// build under app/, in demo mode) and the download picker. No tracking, no
// third-party scripts.
(() => {
  'use strict';

  const REPO = 'debojitsaha/bedside';
  const LATEST = `https://github.com/${REPO}/releases/latest/download/`;
  const APP = 'app/'; // the phone app's web build, next to this page

  // Same palettes as apps/mobile/src/lib/themes.ts: bg, card, text, accent, on-accent.
  const THEMES = {
    'Midnight Grape': { dark: ['#0F0B1E', '#2A1F4A', '#F2EEFF', '#7C5CFF', '#FFFFFF'], light: ['#F2EEFF', '#FFFFFF', '#0F0B1E', '#7C5CFF', '#FFFFFF'] },
    'Cyber Lime': { dark: ['#0D0D0D', '#1F1F1F', '#F5F5F0', '#D4FF3A', '#0D0D0D'], light: ['#F5F5F0', '#FFFFFF', '#0D0D0D', '#D4FF3A', '#0D0D0D'] },
    'Matcha Latte': { dark: ['#1E2617', '#2F3B24', '#F4F1E8', '#E8B87A', '#1E2617'], light: ['#F4F1E8', '#C9D6A3', '#2F3B24', '#6B8F47', '#FFFFFF'] },
    'Peach Pop': { dark: ['#24130C', '#3B1F14', '#FFF4EC', '#FF8A5B', '#24130C'], light: ['#FFF4EC', '#FFC9A8', '#3B1F14', '#E84A27', '#FFFFFF'] },
    'Ocean Glass': { dark: ['#062A33', '#0E5B6B', '#EAF6F8', '#2BA3B5', '#062A33'], light: ['#EAF6F8', '#9ED8E0', '#062A33', '#2BA3B5', '#FFFFFF'] },
    'Midnight Emerald': { dark: ['#071D16', '#0E3B2E', '#D6F7E8', '#2E7D5B', '#FFFFFF'], light: ['#D6F7E8', '#FFFFFF', '#071D16', '#174D38', '#FFFFFF'] },
    'Sunset Coral': { dark: ['#351016', '#A52E36', '#FFE5DE', '#FF806A', '#351016'], light: ['#FFE5DE', '#FFFFFF', '#351016', '#E25454', '#FFFFFF'] },
    'Arctic Ice': { dark: ['#0B2A3D', '#104E6F', '#E6F8FF', '#4DB6D6', '#0B2A3D'], light: ['#E6F8FF', '#FFFFFF', '#0B2A3D', '#1E7EA0', '#FFFFFF'] },
    'Royal Sapphire': { dark: ['#091747', '#0D2C8E', '#E6F0FF', '#3B82F6', '#FFFFFF'], light: ['#E6F0FF', '#FFFFFF', '#091747', '#1746A2', '#FFFFFF'] },
    'Champagne Gold': { dark: ['#2E1A05', '#5C3311', '#FFF5E1', '#D1A450', '#2E1A05'], light: ['#FFF5E1', '#FFFFFF', '#2E1A05', '#A66B2E', '#FFFFFF'] },
    'Dusty Rose': { dark: ['#381A27', '#6E2D40', '#F7E4E9', '#C27C92', '#381A27'], light: ['#F7E4E9', '#FFFFFF', '#381A27', '#98546D', '#FFFFFF'] },
    'Neon Lime': { dark: ['#0B1405', '#1F3D0D', '#EAFED6', '#8FD728', '#0B1405'], light: ['#EAFED6', '#FFFFFF', '#0B1405', '#4A7C0E', '#FFFFFF'] },
    'Teal Ocean': { dark: ['#062C30', '#0B6B6E', '#D9FAF6', '#2ED4C7', '#062C30'], light: ['#D9FAF6', '#FFFFFF', '#062C30', '#0FA3A8', '#FFFFFF'] },
    Amethyst: { dark: ['#24103D', '#4B1E7A', '#F3E8FF', '#A56DE2', '#FFFFFF'], light: ['#F3E8FF', '#FFFFFF', '#24103D', '#7038A5', '#FFFFFF'] },
    'Burnt Copper': { dark: ['#3B1F0E', '#6A2E14', '#FCE9D8', '#D2693C', '#3B1F0E'], light: ['#FCE9D8', '#FFFFFF', '#3B1F0E', '#A14E22', '#FFFFFF'] },
  };
  const slug = (name) => name.toLowerCase().replace(/\s+/g, '-');
  const bySlug = Object.fromEntries(Object.keys(THEMES).map((n) => [slug(n), n]));

  // App order, grouped. The first SHOWN_AT_FIRST load straight away.
  const GROUPS = [
    ['Getting connected', [
      ['welcome', 'Welcome', 'First open, before any computer is paired'],
      ['scan', 'Scan the pairing code', 'Point the camera at the QR code on your computer'],
      ['type', 'Type it instead', 'Address and PIN from the Bedside menu'],
      ['match', 'Check the code', 'Same code on both screens, so it is your computer'],
      ['guide', 'Gesture guide', 'Shown once after the first pairing'],
    ]],
    ['The remote', [
      ['remote-netflix', 'Remote: Netflix', 'Artwork, skip intro, next episode, subtitles'],
      ['remote-youtube', 'Remote: YouTube', 'Previous and next video'],
      ['idle', 'Nothing playing', 'Volume swipes still work'],
      ['switcher', 'Computers', 'Switch, add, or long-press to forget'],
      ['offline', 'Offline', 'Reconnect, switch or wake it'],
    ]],
    ['Settings', [
      ['settings', 'Settings', 'Haptics, jump length, auto-dim, lock screen'],
      ['appearance', 'Appearance', '15 themes, light and dark, two icon sets'],
      ['sleep', 'Sleep timer', 'Fades the volume, pauses, sleeps the display'],
    ]],
    ['Extras', [
      ['speed', 'Speed', 'From 0.5× to 2×'],
      ['audio', 'Audio', 'Pick the audio track'],
      ['upnext', 'Up next', "What's next on YouTube or Netflix"],
      ['search', 'Search', 'Netflix, YouTube, Prime or Hotstar from the phone'],
      ['trackpad', 'Trackpad', 'Move, click, scroll and type'],
    ]],
    ['More states', [
      ['remote-extras', 'Remote with extras', 'Speed, audio, up next, search and trackpad'],
      ['nearby', 'Nearby computers', 'Found on your Wi-Fi'],
      ['loading', 'Connecting', 'Skeleton while it connects'],
      ['dimmed', 'Dimmed', 'Auto-dim after a while; tap to wake'],
    ]],
  ];
  const SHOWN_AT_FIRST = 6;

  // Every file the release publishes (see .github/workflows/release.yml).
  const FILES = [
    ['mac', 'Bedside-mac.zip', 'Mac', 'Menu bar app, Apple silicon, macOS 13 or later'],
    ['windows', 'Bedside-windows.zip', 'Windows', 'Tray app for Windows 10 and 11'],
    ['extension', 'Bedside-extension.zip', 'Chrome extension', 'For Chrome, Edge or Brave: artwork, skip intro, subtitles'],
    ['extension-firefox', 'Bedside-extension-firefox.xpi', 'Firefox extension', 'The same extension, signed by Mozilla for Firefox'],
    ['iphone', 'Bedside-iphone.ipa', 'iPhone', 'Install with Sideloadly and your Apple ID'],
    ['iphone-extras', 'Bedside-iphone-extras.ipa', 'iPhone extras', 'iPhone app plus widget, Siri shortcuts and Apple Watch'],
    ['android', 'Bedside-android.apk', 'Android', 'Open it on the phone to install'],
  ];

  // A first guess from this device, worked out here and never sent anywhere.
  const ua = navigator.userAgent;
  const extension = /Firefox\//.test(ua) ? 'extension-firefox' : 'extension';
  const guess =
    /Android/.test(ua) ? ['android'] :
    /iPhone|iPad|iPod/.test(ua) ? ['iphone'] :
    /Windows/.test(ua) ? ['windows', extension, 'android'] :
    /Mac OS X|Macintosh/.test(ua) ? ['mac', extension, 'iphone'] : [];

  // ---------------------------------------------------------------- state
  const q = new URLSearchParams(location.search);
  const state = {
    theme: bySlug[q.get('theme')] ? q.get('theme') : 'midnight-grape',
    mode: q.get('mode') === 'light' ? 'light' : 'dark',
    icons: q.get('icons') === 'lucide' ? 'lucide' : 'material',
  };

  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, wa) => '#' + hex(a).map((v, i) => Math.round(v * wa + hex(b)[i] * (1 - wa)).toString(16).padStart(2, '0')).join('');
  const lum = (h) => {
    const [r, g, b] = hex(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  // The accent as text or an icon: pulled toward the text colour until it reads (3:1) on both bg and card.
  const ink = (accent, fg, bg, card) => {
    for (let w = 1; w > 0; w -= 0.1) {
      const c = mix(accent, fg, w);
      if (contrast(c, bg) >= 3 && contrast(c, card) >= 3) return c;
    }
    return fg;
  };

  function applyPageTheme() {
    const [bg, card, fg, accent, onAccent] = THEMES[bySlug[state.theme]][state.mode];
    const s = document.documentElement.style;
    s.setProperty('--bg', bg);
    s.setProperty('--card', card);
    s.setProperty('--fg', fg);
    s.setProperty('--accent', accent);
    s.setProperty('--on-accent', onAccent);
    s.setProperty('--ink', ink(accent, fg, bg, card));
    s.setProperty('--muted', mix(fg, bg, 0.6));
    s.setProperty('--line', mix(fg, bg, 0.14));
    document.documentElement.dataset.mode = state.mode;
    document.querySelector('meta[name="theme-color"]').content = bg;
    document.getElementById('theme-name').textContent = bySlug[state.theme];
  }

  function demoUrl(screen) {
    const p = new URLSearchParams({ demo: screen, theme: state.theme, mode: state.mode, icons: state.icons });
    return `${APP}?${p}`;
  }

  // ---------------------------------------------------------------- phones
  const fit = new ResizeObserver((entries) => {
    for (const e of entries) e.target.style.setProperty('--s', String(e.contentRect.width / 390));
  });

  function loadPhone(phone) {
    const screen = phone.querySelector('.screen');
    let frame = screen.querySelector('iframe');
    if (!frame) {
      frame = document.createElement('iframe');
      frame.title = `Bedside screen: ${phone.dataset.label || phone.dataset.screen}`;
      frame.loading = phone.hasAttribute('data-eager') ? 'eager' : 'lazy';
      frame.tabIndex = -1;
      frame.setAttribute('aria-hidden', 'true');
      frame.addEventListener('load', () => screen.classList.add('loaded'));
      screen.appendChild(frame);
      fit.observe(screen);
    }
    const url = demoUrl(phone.dataset.screen);
    if (frame.getAttribute('src') !== url) {
      screen.classList.remove('loaded');
      frame.src = url;
    }
  }

  function makeShot(group, id, label, caption) {
    const fig = document.createElement('figure');
    fig.className = 'shot';
    fig.innerHTML =
      `<div class="phone" data-screen="${id}" data-label="${label}"><div class="screen"><span class="skeleton" aria-hidden="true"></span></div></div>` +
      `<figcaption><small>${group}</small><b>${label}</b><span>${caption}</span></figcaption>`;
    return fig;
  }

  const gallery = document.getElementById('gallery');
  const more = document.getElementById('gallery-more');
  let n = 0;
  for (const [group, screens] of GROUPS) {
    for (const [id, label, caption] of screens) {
      (n < SHOWN_AT_FIRST ? gallery : more).appendChild(makeShot(group, id, label, caption));
      n++;
    }
  }

  const visiblePhones = () => document.querySelectorAll('.hero .phone, #gallery .phone, #gallery-more:not([hidden]) .phone');
  const refresh = () => visiblePhones().forEach(loadPhone);

  const showAll = document.getElementById('show-all');
  const showAllLabel = showAll.querySelector('span');
  showAllLabel.textContent = `Show all ${n} screens`;
  showAll.addEventListener('click', () => {
    const open = more.hidden;
    more.hidden = !open;
    showAll.setAttribute('aria-expanded', String(open));
    showAllLabel.textContent = open ? 'Show fewer screens' : `Show all ${n} screens`;
    if (open) refresh();
    else document.getElementById('screens').scrollIntoView();
  });

  // ---------------------------------------------------------------- controls
  const swatches = document.getElementById('swatches');
  for (const name of Object.keys(THEMES)) {
    const [bg, , , accent] = THEMES[name][state.mode];
    const label = document.createElement('label');
    label.className = 'swatch';
    label.title = name;
    label.innerHTML = `<input type="radio" name="theme" value="${slug(name)}" aria-label="${name}"><span></span>`;
    label.style.setProperty('--sw-bg', bg);
    label.style.setProperty('--sw-accent', accent);
    swatches.appendChild(label);
  }

  function paintSwatches() {
    for (const label of swatches.children) {
      const [bg, , , accent] = THEMES[bySlug[label.querySelector('input').value]][state.mode];
      label.style.setProperty('--sw-bg', bg);
      label.style.setProperty('--sw-accent', accent);
    }
  }

  const form = document.getElementById('controls');
  const radio = (name, value) => form.querySelector(`input[name="${name}"][value="${value}"]`);
  for (const key of ['theme', 'mode', 'icons']) radio(key, state[key]).checked = true;
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('change', (e) => {
    if (!(e.target.name in state)) return;
    state[e.target.name] = e.target.value;
    const url = new URL(location.href);
    url.search = new URLSearchParams(state).toString();
    history.replaceState(null, '', url);
    applyPageTheme();
    paintSwatches();
    refresh();
  });

  applyPageTheme();
  paintSwatches();
  refresh();

  // ---------------------------------------------------------------- download picker
  const list = document.getElementById('files');
  for (const [id, file, name, desc] of FILES) {
    const checked = guess.includes(id);
    const li = document.createElement('li');
    li.innerHTML =
      `<label><input type="checkbox" name="file" value="${file}" id="f-${id}"${checked ? ' checked' : ''}>` +
      `<span><span class="file-name">${name}</span><span class="file-desc">${desc} · ${file}</span></span></label>` +
      `<a class="file-link" href="${LATEST}${file}" aria-label="Download ${name} (${file})">Direct link</a>`;
    list.appendChild(li);
  }

  // Highlight the bundle for this computer.
  const os = guess.includes('windows') ? 'windows' : guess.includes('mac') ? 'mac' : null;
  if (os) document.querySelectorAll('.bundle').forEach((b) => b.classList.toggle('featured', b.dataset.for === os));

  const picker = document.getElementById('picker');
  const button = document.getElementById('download-selected');
  const status = document.getElementById('picker-status');
  const chosen = () => [...picker.querySelectorAll('input[name="file"]:checked')].map((i) => i.value);
  const sync = () => {
    const k = chosen().length;
    button.disabled = k === 0;
    button.textContent = k > 1 ? `Download ${k} files` : 'Download selected';
    status.textContent = k === 0 ? 'Pick one or more.' : '';
  };
  picker.addEventListener('change', sync);
  sync();

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  picker.addEventListener('submit', async (e) => {
    e.preventDefault();
    const files = chosen();
    button.disabled = true;
    for (const [i, file] of files.entries()) {
      status.textContent = `Starting ${i + 1} of ${files.length}: ${file}`;
      const a = document.createElement('a');
      a.href = LATEST + file;
      a.download = file;
      a.rel = 'noopener';
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (i < files.length - 1) await sleep(1200);
    }
    status.textContent = `Started ${files.length} download${files.length > 1 ? 's' : ''}. Not seeing them? Allow multiple downloads, or use the direct links.`;
    button.disabled = false;
  });

  // ---------------------------------------------------------------- latest version (best effort)
  fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } })
    .then((r) => (r.ok ? r.json() : null))
    .then((rel) => {
      if (!rel || !rel.tag_name) return;
      const a = document.getElementById('latest-version');
      a.href = rel.html_url;
      a.textContent = `Latest: ${rel.tag_name}`;
    })
    .catch(() => {});
})();
