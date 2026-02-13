import Foundation
import AuthenticationServices

@MainActor
protocol GoogleIdentityProviding {
  func fetchGoogleIDToken() async throws -> String
}

@MainActor
protocol AppleIdentityProviding {
  func fetchAppleIDToken(nonce: String?) async throws -> String
}

enum AuthProvider {
  case google
  case apple
}

@MainActor
final class AuthService {
  private let apiClient: APIClient
  private let sessionStore: SessionStore
  private let googleProvider: GoogleIdentityProviding
  private let appleProvider: AppleIdentityProviding

  init(
    apiClient: APIClient,
    sessionStore: SessionStore,
    googleProvider: GoogleIdentityProviding,
    appleProvider: AppleIdentityProviding
  ) {
    self.apiClient = apiClient
    self.sessionStore = sessionStore
    self.googleProvider = googleProvider
    self.appleProvider = appleProvider
  }

  func signIn(with provider: AuthProvider) async throws {
    switch provider {
    case .google:
      let idToken = try await googleProvider.fetchGoogleIDToken()
      let session: SessionDTO = try await apiClient.request(
        "auth/google",
        method: "POST",
        body: AuthRequest(idToken: idToken, nonce: nil)
      )
      sessionStore.updateSession(token: session.token, user: session.user)
    case .apple:
      let nonce = UUID().uuidString
      let idToken = try await appleProvider.fetchAppleIDToken(nonce: nonce)
      let session: SessionDTO = try await apiClient.request(
        "auth/apple",
        method: "POST",
        body: AuthRequest(idToken: idToken, nonce: nonce)
      )
      sessionStore.updateSession(token: session.token, user: session.user)
    }
  }
}

struct AuthRequest: Encodable {
  let idToken: String
  let nonce: String?
}

struct UnsupportedGoogleProvider: GoogleIdentityProviding {
  func fetchGoogleIDToken() async throws -> String {
    throw APIError(message: "Google Sign-In provider is not configured", code: "google_not_configured")
  }
}

struct UnsupportedAppleProvider: AppleIdentityProviding {
  func fetchAppleIDToken(nonce: String?) async throws -> String {
    throw APIError(message: "Apple Sign-In provider is not configured", code: "apple_not_configured")
  }
}
