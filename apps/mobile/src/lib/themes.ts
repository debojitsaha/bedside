// The 15 approved palettes, each with a dark and a light set. muted and line
// are mixed from text and bg so every theme gets them for free.
export type Mode = 'dark' | 'light';

export interface Colors {
  bg: string;
  card: string;
  fg: string;
  muted: string;
  line: string;
  accent: string;
  onAccent: string;
  good: string;
  bad: string;
}

type Five = readonly [bg: string, card: string, fg: string, accent: string, onAccent: string];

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
} as const satisfies Record<string, Record<Mode, Five>>;

export type ThemeName = keyof typeof THEMES;

export const THEME_NAMES = Object.keys(THEMES) as ThemeName[];
export const DEFAULT_THEME: ThemeName = 'Midnight Grape';

export const GOOD = '#34C759';
export const BAD = '#FF453A';

/** "Midnight Grape" -> "midnight-grape" (app icon file names, ?theme= in demos). */
export function themeSlug(name: ThemeName): string {
  return name.toLowerCase().replace(/\s+/g, '-');
}

export function themeFromSlug(slug: string | null | undefined): ThemeName | null {
  return THEME_NAMES.find((n) => themeSlug(n) === slug) ?? null;
}

export function isThemeName(v: unknown): v is ThemeName {
  return typeof v === 'string' && v in THEMES;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, wa: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x
    .map((v, i) => Math.round(v * wa + y[i] * (1 - wa)).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

export function colorsFor(name: ThemeName, mode: Mode): Colors {
  const [bg, card, fg, accent, onAccent] = THEMES[name][mode];
  return { bg, card, fg, accent, onAccent, muted: mix(fg, bg, 0.6), line: mix(fg, bg, 0.14), good: GOOD, bad: BAD };
}

/** "#7C5CFF" -> "124 92 255", the form tailwind.config.js reads as rgb(var(--x) / a). */
export function triplet(hex: string): string {
  return rgb(hex).join(' ');
}
