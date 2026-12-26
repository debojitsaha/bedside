// Per-site knowledge: which buttons skip intros or start the next episode,
// and how to seek safely. Selectors change when sites ship redesigns, so
// every action falls back to finding a visible button by its label.
// Selectors here are best-effort and need checking on the live sites.

export interface SiteAdapter {
  name: string;
  matches(host: string): boolean;
  skipIntro?: string[];
  nextEpisode?: string[];
  subtitles?: string[];
  /** Netflix breaks if video.currentTime is set; it needs its own player API. */
  seekInPage?: boolean;
  /** Subtitles go through the site's own player API, not a button. */
  subtitlesInPage?: boolean;
  /** Where the title is on the page, when document.title and Media Session don't have it. */
  titleSelector?: string;
}

export const SITES: SiteAdapter[] = [
  {
    name: 'Netflix',
    matches: (h) => h.endsWith('netflix.com'),
    skipIntro: ['[data-uia="player-skip-intro"]', '[data-uia="player-skip-recap"]', '[data-uia="player-skip-preplay"]'],
    nextEpisode: ['[data-uia="next-episode-seamless-button"]', '[data-uia="control-next"]'],
    seekInPage: true,
    subtitlesInPage: true,
    titleSelector: '[data-uia="video-title"]',
  },
  {
    name: 'YouTube',
    matches: (h) => h.endsWith('youtube.com'),
    skipIntro: ['.ytp-skip-ad-button', '.ytp-ad-skip-button-modern', '.ytp-ad-skip-button'],
    nextEpisode: ['.ytp-next-button'],
    subtitles: ['.ytp-subtitles-button'],
  },
  {
    name: 'Prime Video',
    matches: (h) => h.endsWith('primevideo.com') || /(^|\.)amazon\.(com|in)$/.test(h),
    skipIntro: ['.atvwebplayersdk-skipelement-button'],
    nextEpisode: ['.atvwebplayersdk-nextupcard-button'],
    subtitles: ['.atvwebplayersdk-subtitleaudiomenu-button'],
  },
  {
    name: 'JioHotstar',
    matches: (h) => h.endsWith('hotstar.com') || h.endsWith('jiohotstar.com'),
    // No stable selectors known yet: the label fallback does the work.
  },
];

export function siteFor(host: string): SiteAdapter | undefined {
  return SITES.find((s) => s.matches(host));
}

const LABELS: Record<'skipIntro' | 'nextEpisode', RegExp> = {
  skipIntro: /^\s*skip\s+(intro|recap|credits|ad|ads)\b/i,
  nextEpisode: /^\s*(next\s+episode|play\s+next|next)\b/i,
};

function visible(el: Element): el is HTMLElement {
  const r = (el as HTMLElement).getBoundingClientRect?.();
  return !!r && r.width > 0 && r.height > 0;
}

/** Find the button for an action: site selectors first, then by label. */
export function findButton(site: SiteAdapter | undefined, what: 'skipIntro' | 'nextEpisode' | 'subtitles'): HTMLElement | null {
  for (const sel of site?.[what] ?? []) {
    const el = document.querySelector(sel);
    if (el && visible(el)) return el;
  }
  if (what === 'subtitles') return null;
  const re = LABELS[what];
  for (const el of document.querySelectorAll('button, [role="button"]')) {
    const label = (el.getAttribute('aria-label') || el.textContent || '').trim();
    if (re.test(label) && visible(el)) return el;
  }
  return null;
}
