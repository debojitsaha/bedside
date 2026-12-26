// Shortcuts actions that open Bedside with a deep link; the app connects to
// the computer and sends the action (see src/lib/deepActions.ts).
import AppIntents
import Foundation

@available(iOS 18.0, *)
private func open(_ action: String) -> OpenURLIntent {
  OpenURLIntent(URL(string: "bedside://do/\(action)")!)
}

@available(iOS 18.0, *)
struct PlayPauseIntent: AppIntent {
  static let title: LocalizedStringResource = "Play or pause"
  static let description = IntentDescription("Plays or pauses what's on your computer.")
  static var openAppWhenRun: Bool { true }

  func perform() async throws -> some IntentResult & OpensIntent {
    .result(opensIntent: open("play_pause"))
  }
}

@available(iOS 18.0, *)
struct SkipIntroIntent: AppIntent {
  static let title: LocalizedStringResource = "Skip intro"
  static let description = IntentDescription("Skips the intro of what's playing on your computer.")
  static var openAppWhenRun: Bool { true }

  func perform() async throws -> some IntentResult & OpensIntent {
    .result(opensIntent: open("skip_intro"))
  }
}

@available(iOS 18.0, *)
struct SleepTimer30Intent: AppIntent {
  static let title: LocalizedStringResource = "Sleep timer, 30 minutes"
  static let description = IntentDescription("Pauses your computer and sleeps its display in 30 minutes.")
  static var openAppWhenRun: Bool { true }

  func perform() async throws -> some IntentResult & OpensIntent {
    .result(opensIntent: open("sleep30"))
  }
}

@available(iOS 18.0, *)
struct BedsideShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: PlayPauseIntent(),
      phrases: ["Pause with \(.applicationName)", "Play with \(.applicationName)"],
      shortTitle: "Play or pause",
      systemImageName: "playpause.fill"
    )
    AppShortcut(
      intent: SkipIntroIntent(),
      phrases: ["Skip the intro with \(.applicationName)", "Skip intro with \(.applicationName)"],
      shortTitle: "Skip intro",
      systemImageName: "forward.fill"
    )
    AppShortcut(
      intent: SleepTimer30Intent(),
      phrases: ["Start a sleep timer with \(.applicationName)", "Sleep timer with \(.applicationName)"],
      shortTitle: "Sleep timer",
      systemImageName: "moon.zzz.fill"
    )
  }
}

@main
@available(iOS 18.0, *)
struct BedsideIntentsExtension: AppIntentsExtension {}
