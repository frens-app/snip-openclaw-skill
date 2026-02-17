import SwiftUI

struct ProfileView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var logoutError: String?
  @State private var isLoggingOut = false

  var body: some View {
    List {
      Section("Profile") {
        row("Email", sessionStore.user?.email ?? "Unknown")
      }

      Section {
        Button("Log out", role: .destructive) {
          Task { await logout() }
        }
        .disabled(isLoggingOut)
      }

      if let logoutError {
        Section {
          Text(logoutError)
            .foregroundStyle(.red)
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

  @MainActor
  private func logout() async {
    isLoggingOut = true
    logoutError = nil
    defer { isLoggingOut = false }

    do {
      let authService = AuthService(
        apiClient: APIClient(tokenProvider: sessionStore),
        sessionStore: sessionStore,
        googleProvider: UnsupportedGoogleProvider(),
        appleProvider: UnsupportedAppleProvider()
      )
      try await authService.signOut()
    } catch {
      sessionStore.clearSession()
      logoutError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }
}
