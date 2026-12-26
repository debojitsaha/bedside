// app.json is the base config. The iOS widget, App Intents and Apple Watch
// targets (targets/*, @bacons/apple-targets) are added only when
// BEDSIDE_APPLE_TARGETS=1, so the default unsigned iOS build stays as it was.
// BEDSIDE_APPLE_TEAM_ID sets ios.appleTeamId for signing them.
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  if (process.env.BEDSIDE_APPLE_TARGETS !== '1') return config as ExpoConfig;
  const teamId = process.env.BEDSIDE_APPLE_TEAM_ID;
  return {
    ...config,
    ios: { ...config.ios, ...(teamId ? { appleTeamId: teamId } : {}) },
    plugins: [...(config.plugins ?? []), '@bacons/apple-targets'],
  } as ExpoConfig;
};
