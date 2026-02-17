import Foundation
import AuthenticationServices
import UIKit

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

  var authService: String {
    switch self {
    case .google:
      return "GOOGLE"
    case .apple:
      return "APPLE"
    }
  }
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
    let idToken: String
    let nonce: String?

    switch provider {
    case .google:
      idToken = try await googleProvider.fetchGoogleIDToken()
      nonce = nil
    case .apple:
      nonce = nil
      idToken = try await appleProvider.fetchAppleIDToken(nonce: nonce)
    }

    let session: AuthSessionDTO = try await apiClient.request(
      "auth/login",
      method: "POST",
      body: AuthLoginRequest(
        authService: provider.authService,
        idToken: idToken,
        nonce: nonce,
        installId: sessionStore.installId,
        device: DeviceMetadataPayload.current(pushToken: sessionStore.pushTokenHex)
      )
    )

    sessionStore.updateSession(from: session)
  }

  func signOut(allDevices: Bool = false) async throws {
    defer { sessionStore.clearSession() }

    guard sessionStore.isAuthenticated else {
      return
    }

    let path = allDevices ? "auth/logout-all" : "auth/logout"
    _ = try await apiClient.request(path, method: "POST") as EmptyResponse
  }
}

struct AuthLoginRequest: Encodable {
  let authService: String
  let idToken: String
  let nonce: String?
  let installId: String
  let device: DeviceMetadataPayload
}

struct DeviceMetadataPayload: Encodable {
  let platform: String
  let name: String?
  let osVersion: String?
  let appVersion: String?
  let buildNumber: String?
  let pushToken: String?

  @MainActor
  static func current(pushToken: String?) -> DeviceMetadataPayload {
    let appVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
    let buildNumber = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String

    return DeviceMetadataPayload(
      platform: "IOS",
      name: UIDevice.current.name,
      osVersion: "\(UIDevice.current.systemName) \(UIDevice.current.systemVersion)",
      appVersion: appVersion,
      buildNumber: buildNumber,
      pushToken: pushToken
    )
  }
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

@MainActor
final class AppleSignInProvider: NSObject, AppleIdentityProviding {
  private var activeDelegate: AppleAuthorizationDelegate?

  func fetchAppleIDToken(nonce: String?) async throws -> String {
    try await withCheckedThrowingContinuation { continuation in
      let request = ASAuthorizationAppleIDProvider().createRequest()
      request.requestedScopes = [.fullName, .email]
      if let nonce, !nonce.isEmpty {
        request.nonce = nonce
      }

      let delegate = AppleAuthorizationDelegate(continuation: continuation) { [weak self] in
        self?.activeDelegate = nil
      }
      activeDelegate = delegate

      let controller = ASAuthorizationController(authorizationRequests: [request])
      controller.delegate = delegate
      controller.presentationContextProvider = delegate
      controller.performRequests()
    }
  }
}

@MainActor
private final class AppleAuthorizationDelegate: NSObject, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
  private let continuation: CheckedContinuation<String, Error>
  private let onFinish: () -> Void
  private var didResume = false

  init(
    continuation: CheckedContinuation<String, Error>,
    onFinish: @escaping () -> Void
  ) {
    self.continuation = continuation
    self.onFinish = onFinish
  }

  func authorizationController(
    controller: ASAuthorizationController,
    didCompleteWithAuthorization authorization: ASAuthorization
  ) {
    guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential else {
      finish(with: .failure(APIError(message: "Invalid Apple credential", code: "apple_credential_invalid")))
      return
    }

    guard
      let identityTokenData = credential.identityToken,
      let identityToken = String(data: identityTokenData, encoding: .utf8)
    else {
      finish(with: .failure(APIError(message: "Apple identity token missing", code: "apple_id_token_missing")))
      return
    }

    finish(with: .success(identityToken))
  }

  func authorizationController(
    controller: ASAuthorizationController,
    didCompleteWithError error: Error
  ) {
    finish(with: .failure(error))
  }

  func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
      .first(where: \.isKeyWindow) ?? ASPresentationAnchor()
  }

  private func finish(with result: Result<String, Error>) {
    guard !didResume else {
      return
    }
    didResume = true

    switch result {
    case .success(let token):
      continuation.resume(returning: token)
    case .failure(let error):
      continuation.resume(throwing: error)
    }

    onFinish()
  }
}
