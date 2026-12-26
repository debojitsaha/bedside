// Apple Watch remote: play/pause, ±10 s and volume. Buttons go to the iPhone
// over WatchConnectivity; _shared/BedsideWatchRelay.m (compiled into the iPhone
// app too) opens the matching bedside://do/<action> link there. Built only with
// BEDSIDE_APPLE_TARGETS=1 (see app.config.ts).
/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'watch',
  displayName: 'Bedside',
  colors: {
    $accent: '#7C5CFF',
  },
  images: {
    logo: '../../assets/logo-template.png',
  },
  frameworks: ['SwiftUI', 'WatchConnectivity'],
  deploymentTarget: '10.0',
};
