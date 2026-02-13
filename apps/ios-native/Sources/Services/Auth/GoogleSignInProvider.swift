@preconcurrency import GoogleSignIn
import UIKit

@MainActor
struct GoogleSignInProvider: GoogleIdentityProviding {
  func fetchGoogleIDToken() async throws -> String {
    guard !AppConfig.googleIOSClientID.isEmpty, AppConfig.googleIOSClientID != "REPLACE_ME" else {
      throw APIError(message: "Missing GOOGLE_IOS_CLIENT_ID", code: "google_client_id_missing")
    }

    guard
      let presentingViewController = UIApplication.shared.connectedScenes
        .compactMap({ $0 as? UIWindowScene })
        .flatMap({ $0.windows })
        .first(where: { $0.isKeyWindow })?
        .rootViewController
    else {
      throw APIError(message: "Could not find presenting view controller", code: "google_presenter_missing")
    }

    let serverClientID = AppConfig.googleServerClientID
    GIDSignIn.sharedInstance.configuration = GIDConfiguration(
      clientID: AppConfig.googleIOSClientID,
      serverClientID: (serverClientID.isEmpty || serverClientID == "REPLACE_ME") ? nil : serverClientID
    )

    let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presentingViewController)

    guard let idToken = result.user.idToken?.tokenString else {
      throw APIError(message: "Google ID token missing from sign-in result", code: "google_id_token_missing")
    }

    return idToken
  }
}
