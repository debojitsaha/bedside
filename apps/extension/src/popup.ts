// Popup: connection status and the System / Light / Dark theme setting.
type Theme = 'system' | 'light' | 'dark';

function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#theme button')) {
    b.setAttribute('aria-pressed', String(b.dataset.theme === t));
  }
}

async function main() {
  const { theme = 'system' } = await chrome.storage.local.get('theme');
  applyTheme(theme as Theme);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#theme button')) {
    b.addEventListener('click', () => {
      const t = b.dataset.theme as Theme;
      applyTheme(t);
      chrome.storage.local.set({ theme: t });
    });
  }
  const { connected, error, sessions = [] } = await chrome.storage.session.get(['connected', 'error', 'sessions']);
  document.getElementById('dot')!.classList.toggle('on', !!connected);
  document.getElementById('status')!.textContent = connected
    ? 'Connected to the bedside agent'
    : `Agent not reachable${error ? `: ${error}` : ''}`;
  document.getElementById('sessions')!.textContent = (sessions as string[]).length
    ? (sessions as string[]).join(' · ')
    : 'Nothing playing in this browser';
}

main();
