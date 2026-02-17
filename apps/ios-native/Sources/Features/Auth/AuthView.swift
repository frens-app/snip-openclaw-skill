import SwiftUI

struct AuthView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var errorMessage: String?
  @State private var isLoading = false

  var body: some View {
    VStack(spacing: 16) {
      Text("Snip")
        .font(.largeTitle.bold())

      Button("Continue with Apple") {
        Task { await signIn(.apple) }
      }
      .buttonStyle(.borderedProminent)
      .disabled(isLoading)

      Button("Continue with Google") {
        Task { await signIn(.google) }
      }
      .buttonStyle(.bordered)
      .disabled(isLoading)

      if let errorMessage {
        Text(errorMessage)
          .foregroundStyle(.red)
      }
    }
    .padding()
  }

  private func signIn(_ provider: AuthProvider) async {
    isLoading = true
    errorMessage = nil
    defer { isLoading = false }

    let authService = AuthService(
      apiClient: APIClient(tokenProvider: sessionStore),
      sessionStore: sessionStore,
      googleProvider: GoogleSignInProvider(),
      appleProvider: AppleSignInProvider()
    )

    do {
      try await authService.signIn(with: provider)
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }
}
