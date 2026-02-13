import SwiftUI

@main
struct SnipNativeApp: App {
  @StateObject private var sessionStore = SessionStore()

  var body: some Scene {
    WindowGroup {
      RootView()
        .environmentObject(sessionStore)
    }
  }
}
