// Bedside on the wrist. Each button sends {"action": "<deep action>"} to the
// iPhone, which relays it to the computer while Bedside is open there.
import SwiftUI
import WatchConnectivity
import WatchKit

final class PhoneLink: NSObject, ObservableObject, WCSessionDelegate {
  static let shared = PhoneLink()
  @Published private(set) var reachable = false

  override init() {
    super.init()
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  func send(_ action: String) {
    let session = WCSession.default
    guard session.activationState == .activated, session.isReachable else { return }
    session.sendMessage(["action": action], replyHandler: nil, errorHandler: nil)
  }

  private func refresh(_ session: WCSession) {
    let value = session.activationState == .activated && session.isReachable
    DispatchQueue.main.async { self.reachable = value }
  }

  func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
    refresh(session)
  }

  func sessionReachabilityDidChange(_ session: WCSession) {
    refresh(session)
  }
}

private let accent = Color(red: 0x7C / 255, green: 0x5C / 255, blue: 0xFF / 255)
private let card = Color(red: 0x2A / 255, green: 0x1F / 255, blue: 0x4A / 255)

private struct RoundButton: View {
  let symbol: String
  let label: String
  let action: String
  var primary = false
  @ObservedObject var phone: PhoneLink

  var body: some View {
    Button {
      phone.send(action)
      WKInterfaceDevice.current().play(.click)
    } label: {
      Image(systemName: symbol)
        .font(.system(size: primary ? 22 : 17, weight: .semibold))
        .foregroundStyle(.white)
        .frame(width: primary ? 56 : 44, height: primary ? 56 : 44)
        .background(Circle().fill(primary ? accent : card))
    }
    .buttonStyle(.plain)
    .accessibilityLabel(label)
    .disabled(!phone.reachable)
    .opacity(phone.reachable ? 1 : 0.4)
  }
}

struct ContentView: View {
  @StateObject private var phone = PhoneLink.shared

  var body: some View {
    VStack(spacing: 10) {
      HStack(spacing: 6) {
        Image("logo")
          .renderingMode(.template)
          .resizable()
          .scaledToFit()
          .frame(width: 18, height: 18)
          .foregroundStyle(accent)
        Text("Bedside")
          .font(.system(size: 15, weight: .bold, design: .rounded))
      }
      HStack(spacing: 8) {
        RoundButton(symbol: "gobackward.10", label: "Jump back", action: "back", phone: phone)
        RoundButton(symbol: "playpause.fill", label: "Play or pause", action: "play_pause", primary: true, phone: phone)
        RoundButton(symbol: "goforward.10", label: "Jump forward", action: "fwd", phone: phone)
      }
      HStack(spacing: 8) {
        RoundButton(symbol: "speaker.wave.1.fill", label: "Volume down", action: "volume_down", phone: phone)
        RoundButton(symbol: "speaker.wave.3.fill", label: "Volume up", action: "volume_up", phone: phone)
      }
      if !phone.reachable {
        Text("Open Bedside on your iPhone")
          .font(.system(size: 12, design: .rounded))
          .foregroundStyle(.secondary)
          .multilineTextAlignment(.center)
      }
    }
  }
}

@main
struct BedsideWatchApp: App {
  var body: some Scene {
    WindowGroup {
      ContentView()
    }
  }
}
