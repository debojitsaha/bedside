// App Intents for Shortcuts, Spotlight and Siri ("Pause with Bedside").
// Each opens the app with its bedside://do/<action> link. Built only with
// BEDSIDE_APPLE_TARGETS=1 (see app.config.ts). OpenURLIntent needs iOS 18.
/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'app-intent',
  displayName: 'Bedside Shortcuts',
  frameworks: ['AppIntents'],
  deploymentTarget: '18.0',
};
