import AuthenticationServices
import Foundation

@MainActor
final class OAuthService: NSObject {
  private let apiClient: APIClient
  private var activeSession: ASWebAuthenticationSession?

  init(apiClient: APIClient) {
    self.apiClient = apiClient
  }

  func connect(apiSlug: String) async throws {
    let response: OAuthInitiateResponseDTO = try await apiClient.request(
      "connections/\(apiSlug)/initiate",
      method: "POST",
      body: ["returnTo": "snip://oauth/callback"]
    )

    guard let authURL = URL(string: response.authorizationUrl) else {
      throw APIError(message: "Invalid OAuth authorization URL", code: "invalid_oauth_url")
    }

    try await startSession(with: authURL)
  }

  private func startSession(with url: URL) async throws {
    try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
      let session = ASWebAuthenticationSession(url: url, callbackURLScheme: "snip") { callbackURL, error in
        if let error {
          continuation.resume(throwing: error)
          return
        }

        guard let callbackURL else {
          continuation.resume(throwing: APIError(message: "Missing OAuth callback URL", code: "oauth_callback_missing"))
          return
        }

        guard callbackURL.host == "oauth" else {
          continuation.resume(throwing: APIError(message: "Invalid OAuth callback host", code: "oauth_callback_invalid_host"))
          return
        }

        continuation.resume(returning: ())
      }

      session.prefersEphemeralWebBrowserSession = true
      activeSession = session
      _ = session.start()
    }
  }
}
