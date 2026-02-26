import Foundation

@MainActor
final class SessionStore: ObservableObject, TokenProviding {
  @Published private(set) var authToken: String?
  @Published private(set) var refreshToken: String?
  @Published private(set) var accessTokenExpiresAt: Date?
  @Published private(set) var refreshTokenExpiresAt: Date?
  @Published private(set) var sessionId: String?
  @Published private(set) var userDeviceId: String?
  @Published private(set) var installId: String = ""
  @Published private(set) var pushTokenHex: String?
  @Published private(set) var user: UserDTO?
  @Published private(set) var pendingPushRoute: PushNotificationRoute?
  @Published private(set) var pendingAgentGrantUserCode: String?

  private let keychain: KeychainStore
  private let defaults: UserDefaults
  private let encoder = JSONEncoder()
  private let decoder = DateDecoding.decoder
  private let refreshThresholdSeconds: TimeInterval = 120

  private var refreshTask: Task<String?, Error>?

  var isAuthenticated: Bool {
    authToken?.isEmpty == false && refreshToken?.isEmpty == false
  }

  init(keychain: KeychainStore = KeychainStore(), defaults: UserDefaults = .standard) {
    self.keychain = keychain
    self.defaults = defaults
    restore()
  }

  func restore() {
    authToken = try? keychain.get(.accessToken)
    refreshToken = try? keychain.get(.refreshToken)
    installId = restoreInstallId()
    pushTokenHex = defaults.string(forKey: "session.pushTokenHex")

    if let userData = defaults.data(forKey: "session.user") {
      user = try? decoder.decode(UserDTO.self, from: userData)
    }

    if let rawAccessExpiresAt = defaults.object(forKey: "session.accessTokenExpiresAt") as? TimeInterval {
      accessTokenExpiresAt = Date(timeIntervalSince1970: rawAccessExpiresAt)
    }

    if let rawRefreshExpiresAt = defaults.object(forKey: "session.refreshTokenExpiresAt") as? TimeInterval {
      refreshTokenExpiresAt = Date(timeIntervalSince1970: rawRefreshExpiresAt)
    }

    sessionId = defaults.string(forKey: "session.sessionId")
    userDeviceId = defaults.string(forKey: "session.userDeviceId")
  }

  func updateSession(from session: AuthSessionDTO) {
    updateSession(
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      accessTokenExpiresAt: session.accessTokenExpiresAt,
      refreshTokenExpiresAt: session.refreshTokenExpiresAt,
      sessionId: session.sessionId,
      userDeviceId: session.userDeviceId,
      user: session.user
    )
  }

  func updateSession(
    accessToken: String,
    refreshToken: String,
    accessTokenExpiresAt: Date,
    refreshTokenExpiresAt: Date?,
    sessionId: String,
    userDeviceId: String,
    user: UserDTO
  ) {
    authToken = accessToken
    self.refreshToken = refreshToken
    self.accessTokenExpiresAt = accessTokenExpiresAt
    self.refreshTokenExpiresAt = refreshTokenExpiresAt
    self.sessionId = sessionId
    self.userDeviceId = userDeviceId
    self.user = user

    try? keychain.set(accessToken, for: .accessToken)
    try? keychain.set(refreshToken, for: .refreshToken)

    defaults.set(accessTokenExpiresAt.timeIntervalSince1970, forKey: "session.accessTokenExpiresAt")
    if let refreshTokenExpiresAt {
      defaults.set(refreshTokenExpiresAt.timeIntervalSince1970, forKey: "session.refreshTokenExpiresAt")
    } else {
      defaults.removeObject(forKey: "session.refreshTokenExpiresAt")
    }

    defaults.set(sessionId, forKey: "session.sessionId")
    defaults.set(userDeviceId, forKey: "session.userDeviceId")
    defaults.set(try? encoder.encode(user), forKey: "session.user")
  }

  func updatePushTokenHex(_ token: String?) {
    let normalized = token?.trimmingCharacters(in: .whitespacesAndNewlines)
    let persisted = normalized?.isEmpty == true ? nil : normalized
    pushTokenHex = persisted
    if let persisted {
      defaults.set(persisted, forKey: "session.pushTokenHex")
    } else {
      defaults.removeObject(forKey: "session.pushTokenHex")
    }
  }

  func clearSession() {
    authToken = nil
    refreshToken = nil
    accessTokenExpiresAt = nil
    refreshTokenExpiresAt = nil
    sessionId = nil
    userDeviceId = nil
    user = nil
    refreshTask = nil

    keychain.delete(.accessToken)
    keychain.delete(.refreshToken)

    defaults.removeObject(forKey: "session.accessTokenExpiresAt")
    defaults.removeObject(forKey: "session.refreshTokenExpiresAt")
    defaults.removeObject(forKey: "session.sessionId")
    defaults.removeObject(forKey: "session.userDeviceId")
    defaults.removeObject(forKey: "session.user")
    pendingPushRoute = nil
  }

  func queueAgentGrantUserCode(_ userCode: String) {
    let trimmed = userCode.trimmingCharacters(in: .whitespacesAndNewlines)
    guard trimmed.range(of: #"^\d{8}$"#, options: .regularExpression) != nil else {
      return
    }
    pendingAgentGrantUserCode = trimmed
  }

  func clearPendingAgentGrantUserCode() {
    pendingAgentGrantUserCode = nil
  }

  func queuePushRoute(_ route: PushNotificationRoute) {
    pendingPushRoute = route
  }

  func clearPendingPushRoute() {
    pendingPushRoute = nil
  }

  func accessTokenForRequest() async throws -> String? {
    guard authToken?.isEmpty == false else {
      return nil
    }

    if shouldRefreshAccessToken() {
      return try await forceRefreshAccessToken()
    }

    return authToken
  }

  func forceRefreshAccessToken() async throws -> String? {
    guard let refreshToken, !refreshToken.isEmpty else {
      return authToken
    }

    if let refreshTask {
      return try await refreshTask.value
    }

    let task = Task<String?, Error> {
      let session = try await SessionStore.performRefresh(
        refreshToken: refreshToken,
        baseURL: AppConfig.apiBaseURL,
        session: .shared
      )

      await MainActor.run {
        self.updateSession(from: session)
      }

      return session.accessToken
    }

    refreshTask = task

    do {
      let token = try await task.value
      refreshTask = nil
      return token
    } catch {
      refreshTask = nil

      if let apiError = error as? APIError, apiError.code == "http_401" {
        clearSession()
      }

      throw error
    }
  }

  private func shouldRefreshAccessToken() -> Bool {
    guard let accessTokenExpiresAt else {
      return false
    }
    return accessTokenExpiresAt.timeIntervalSinceNow <= refreshThresholdSeconds
  }

  private func restoreInstallId() -> String {
    if let existing = (try? keychain.get(.installId)) ?? nil, !existing.isEmpty {
      return existing
    }

    let generated = UUID().uuidString.lowercased()
    try? keychain.set(generated, for: .installId)
    return generated
  }

  private struct RefreshRequest: Encodable {
    let refreshToken: String
  }

  private static func performRefresh(
    refreshToken: String,
    baseURL: URL,
    session: URLSession
  ) async throws -> AuthSessionDTO {
    guard let url = URL(string: "auth/refresh", relativeTo: baseURL)?.absoluteURL else {
      throw APIError(message: "Invalid refresh URL", code: "invalid_refresh_url")
    }

    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try JSONEncoder().encode(RefreshRequest(refreshToken: refreshToken))

    let (data, response) = try await session.data(for: request)
    guard let httpResponse = response as? HTTPURLResponse else {
      throw URLError(.badServerResponse)
    }

    let decoder = DateDecoding.decoder
    guard (200 ... 299).contains(httpResponse.statusCode) else {
      let parsed = try? decoder.decode(APIError.self, from: data)
      let message = parsed?.message ?? "Refresh failed with status \(httpResponse.statusCode)"
      throw APIError(message: message, code: "http_\(httpResponse.statusCode)")
    }

    return try decoder.decode(AuthSessionDTO.self, from: data)
  }
}

struct PushNotificationRoute: Equatable {
  let requestId: String
  let approvalRequestId: String?
}
