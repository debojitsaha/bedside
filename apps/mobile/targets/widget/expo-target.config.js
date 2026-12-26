// iOS home-screen widget (WidgetKit). Built only with BEDSIDE_APPLE_TARGETS=1
// (see app.config.ts). Buttons are Links to bedside://do/<action>.
/** @type {import('@bacons/apple-targets/app.plugin').Config} */
module.exports = {
  type: 'widget',
  displayName: 'Bedside',
  colors: {
    $widgetBackground: '#0F0B1E',
    $accent: '#7C5CFF',
  },
  images: {
    logo: '../../assets/logo-template.png',
  },
  frameworks: ['SwiftUI', 'WidgetKit'],
  deploymentTarget: '17.0',
};
