// Bedside widget: the mark, "Bedside" and controls that open the app with a
// bedside://do/<action> link; the app connects and sends it. No app group, so
// it shows no title. Small: one tap target (play or pause). Medium: buttons.
import SwiftUI
import WidgetKit

private enum Palette {
  static let bg = Color(red: 0x0F / 255, green: 0x0B / 255, blue: 0x1E / 255)
  static let card = Color(red: 0x2A / 255, green: 0x1F / 255, blue: 0x4A / 255)
  static let fg = Color(red: 0xF2 / 255, green: 0xEE / 255, blue: 0xFF / 255)
  static let muted = Color(red: 0xA4 / 255, green: 0x9E / 255, blue: 0xBA / 255)
  static let accent = Color(red: 0x7C / 255, green: 0x5C / 255, blue: 0xFF / 255)
}

private func deepLink(_ action: String) -> URL {
  URL(string: "bedside://do/\(action)")!
}

struct BedsideEntry: TimelineEntry {
  let date: Date
}

struct BedsideProvider: TimelineProvider {
  func placeholder(in context: Context) -> BedsideEntry { BedsideEntry(date: Date()) }

  func getSnapshot(in context: Context, completion: @escaping (BedsideEntry) -> Void) {
    completion(BedsideEntry(date: Date()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<BedsideEntry>) -> Void) {
    completion(Timeline(entries: [BedsideEntry(date: Date())], policy: .never))
  }
}

private struct Mark: View {
  var body: some View {
    HStack(spacing: 8) {
      Image("logo")
        .renderingMode(.template)
        .resizable()
        .scaledToFit()
        .frame(width: 24, height: 24)
        .foregroundStyle(Palette.accent)
      Text("Bedside")
        .font(.system(size: 15, weight: .bold, design: .rounded))
        .foregroundStyle(Palette.fg)
    }
  }
}

private struct Control: View {
  let symbol: String
  var primary = false

  var body: some View {
    let size: CGFloat = primary ? 48 : 40
    Image(systemName: symbol)
      .font(.system(size: primary ? 20 : 16, weight: .semibold))
      .foregroundStyle(primary ? Color.white : Palette.fg)
      .frame(width: size, height: size)
      .background(Circle().fill(primary ? Palette.accent : Palette.card))
  }
}

private struct LinkControl: View {
  let symbol: String
  let action: String
  let label: String
  var primary = false

  var body: some View {
    Link(destination: deepLink(action)) {
      Control(symbol: symbol, primary: primary)
    }
    .accessibilityLabel(label)
  }
}

struct BedsideWidgetView: View {
  @Environment(\.widgetFamily) private var family

  var body: some View {
    Group {
      if family == .systemSmall {
        VStack(alignment: .leading) {
          Mark()
          Spacer()
          HStack(spacing: 10) {
            Control(symbol: "playpause.fill", primary: true)
            Text("Play or pause")
              .font(.system(size: 13, weight: .semibold, design: .rounded))
              .foregroundStyle(Palette.muted)
          }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .widgetURL(deepLink("play_pause"))
      } else {
        VStack(alignment: .leading) {
          HStack {
            Mark()
            Spacer()
            Link(destination: deepLink("skip_intro")) {
              Text("Skip intro")
                .font(.system(size: 13, weight: .semibold, design: .rounded))
                .foregroundStyle(Palette.fg)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(Capsule().fill(Palette.card))
            }
          }
          Spacer()
          HStack {
            LinkControl(symbol: "backward.end.fill", action: "prev", label: "Previous")
            Spacer()
            LinkControl(symbol: "gobackward.10", action: "back", label: "Jump back")
            Spacer()
            LinkControl(symbol: "playpause.fill", action: "play_pause", label: "Play or pause", primary: true)
            Spacer()
            LinkControl(symbol: "goforward.10", action: "fwd", label: "Jump forward")
            Spacer()
            LinkControl(symbol: "forward.end.fill", action: "next", label: "Next")
          }
        }
      }
    }
    .containerBackground(for: .widget) { Palette.bg }
  }
}

struct BedsideWidget: Widget {
  let kind = "BedsideWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: BedsideProvider()) { _ in
      BedsideWidgetView()
    }
    .configurationDisplayName("Bedside")
    .description("Play, pause and jump on your computer.")
    .supportedFamilies([.systemSmall, .systemMedium])
  }
}

@main
struct BedsideWidgets: WidgetBundle {
  var body: some Widget {
    BedsideWidget()
  }
}
