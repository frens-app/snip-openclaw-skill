import SwiftUI

struct ProfileView: View {
  @EnvironmentObject private var sessionStore: SessionStore

  var body: some View {
    List {
      Section("Profile") {
        row("Email", sessionStore.user?.email ?? "Unknown")
      }

      Section {
        Button("Log out", role: .destructive) {
          sessionStore.clearSession()
        }
      }
    }
    .navigationTitle("Profile")
  }

  private func row(_ title: String, _ value: String) -> some View {
    HStack {
      Text(title)
      Spacer()
      Text(value)
        .foregroundStyle(.secondary)
    }
  }
}
