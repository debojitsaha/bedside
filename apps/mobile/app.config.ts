// app.json is the base config. The iOS widget, App Intents and Apple Watch
// targets (targets/*, @bacons/apple-targets) are added only when
// BEDSIDE_APPLE_TARGETS=1, so the default unsigned iOS build stays as it was.
// BEDSIDE_APPLE_TEAM_ID sets ios.appleTeamId for signing them.
// BEDSIDE_WEB_BASE (e.g. /bedside/app) serves the web build from a sub-path,
// for the screen gallery on GitHub Pages (.github/workflows/pages.yml).
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const webBase = process.env.BEDSIDE_WEB_BASE;
  if (webBase) {
    config = { ...config, experiments: { ...config.experiments, baseUrl: webBase } };
  }
  if (process.env.BEDSIDE_APPLE_TARGETS !== '1') return config as ExpoConfig;
  const teamId = process.env.BEDSIDE_APPLE_TEAM_ID;
  return {
    ...config,
    ios: { ...config.ios, ...(teamId ? { appleTeamId: teamId } : {}) },
    plugins: [...(config.plugins ?? []), '@bacons/apple-targets'],
  } as ExpoConfig;
};
