import AuthenticationServices
import Foundation
import UIKit

@MainActor
final class OAuthService: NSObject, ASWebAuthenticationPresentationContextProviding {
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
        self.activeSession = nil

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

        guard let components = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false) else {
          continuation.resume(throwing: APIError(message: "Invalid OAuth callback URL", code: "oauth_callback_invalid"))
          return
        }

        let queryItems = components.queryItems ?? []
        let ok = queryItems.first(where: { $0.name == "ok" })?.value
        if ok != "true" {
          let message = queryItems.first(where: { $0.name == "error" })?.value ?? "OAuth connection failed"
          continuation.resume(throwing: APIError(message: message, code: "oauth_connection_failed"))
          return
        }

        guard queryItems.first(where: { $0.name == "connectionId" })?.value?.isEmpty == false else {
          continuation.resume(throwing: APIError(message: "OAuth callback missing connection id", code: "oauth_callback_missing_connection_id"))
          return
        }

        continuation.resume(returning: ())
      }

      session.presentationContextProvider = self
      // Use the shared browser session so users can reuse existing Google sign-in.
      session.prefersEphemeralWebBrowserSession = false
      activeSession = session
      if !session.start() {
        activeSession = nil
        continuation.resume(
          throwing: APIError(message: "Could not start OAuth session", code: "oauth_session_start_failed")
        )
      }
    }
  }

  func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .first(where: \.isKeyWindow) ?? ASPresentationAnchor()
  }
}
