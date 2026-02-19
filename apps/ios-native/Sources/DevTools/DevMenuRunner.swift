import Foundation
import OSLog
import UIKit

struct DevMenuResult {
  enum Kind: Equatable {
    case success
    case warning
    case error
  }

  let title: String
  let message: String
  let kind: Kind
}

@MainActor
protocol DevMenuExecuting {
  func execute(_ action: DevMenuAction) async throws -> DevMenuResult
}

@MainActor
final class DevMenuRunner: DevMenuExecuting {
  typealias APIClientFactory = () -> APIClient
  typealias PushServiceFactory = () -> PushService

  private let sessionStore: SessionStore
  private let apiClientFactory: APIClientFactory
  private let pushServiceFactory: PushServiceFactory
  private let baseURLProvider: () -> URL
  private let urlSession: URLSession
  private let pasteboardWriter: (String) -> Void
  private let remoteNotificationRegistrar: () -> Void
  private let logger: Logger

  init(
    sessionStore: SessionStore,
    apiClientFactory: @escaping APIClientFactory,
    pushServiceFactory: @escaping PushServiceFactory,
    baseURLProvider: @escaping () -> URL = { AppConfig.apiBaseURL },
    urlSession: URLSession = .shared,
    pasteboardWriter: @escaping (String) -> Void = { UIPasteboard.general.string = $0 },
    remoteNotificationRegistrar: @escaping () -> Void = { UIApplication.shared.registerForRemoteNotifications() },
    logger: Logger = AppLogger.devtools
  ) {
    self.sessionStore = sessionStore
    self.apiClientFactory = apiClientFactory
    self.pushServiceFactory = pushServiceFactory
    self.baseURLProvider = baseURLProvider
    self.urlSession = urlSession
    self.pasteboardWriter = pasteboardWriter
    self.remoteNotificationRegistrar = remoteNotificationRegistrar
    self.logger = logger
  }

  func execute(_ action: DevMenuAction) async throws -> DevMenuResult {
    logger.info("Dev menu action start: \(action.rawValue, privacy: .public)")

    switch action {
    case .sessionMetadata:
      return sessionMetadataResult()
    case .clearSession:
      return clearSessionResult()
    case .healthPing:
      return try await healthPingResult()
    case .pushPermissionFlow:
      return try await pushPermissionFlowResult()
    case .sendHeartbeat:
      return try await sendHeartbeatResult()
    case .copyDiagnostics:
      return copyDiagnosticsResult()
    }
  }

  private func sessionMetadataResult() -> DevMenuResult {
    let message = [
      "User ID: \(sessionStore.user?.id ?? "none")",
      "Email: \(sessionStore.user?.email ?? "none")",
      "Install ID: \(sessionStore.installId)",
      "Session ID: \(sessionStore.sessionId ?? "none")",
      "User Device ID: \(sessionStore.userDeviceId ?? "none")",
      "Access Token: \(mask(sessionStore.authToken))",
      "Refresh Token: \(mask(sessionStore.refreshToken))",
      "Push Token: \(mask(sessionStore.pushTokenHex))"
    ].joined(separator: "\n")

    return DevMenuResult(title: "Session Metadata", message: message, kind: .success)
  }

  private func clearSessionResult() -> DevMenuResult {
    sessionStore.clearSession()
    return DevMenuResult(
      title: "Session Cleared",
      message: "Local auth/session state was removed.",
      kind: .warning
    )
  }

  private func healthPingResult() async throws -> DevMenuResult {
    let token = try await sessionStore.accessTokenForRequest()
    let baseURL = baseURLProvider()
    let candidates = ["health", "healthz"]

    var lastFailure: String?

    for candidate in candidates {
      guard let url = URL(string: candidate, relativeTo: baseURL)?.absoluteURL else {
        continue
      }

      var request = URLRequest(url: url)
      request.httpMethod = "GET"
      request.setValue("application/json", forHTTPHeaderField: "Accept")
      if let token {
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
      }

      do {
        let (data, response) = try await urlSession.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
          lastFailure = "Non-HTTP response from \(url.absoluteString)"
          continue
        }

        if (200 ... 299).contains(httpResponse.statusCode) {
          let snippet = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
          let body = snippet.isEmpty ? "<empty body>" : String(snippet.prefix(240))
          return DevMenuResult(
            title: "Health Ping OK",
            message: "URL: \(url.absoluteString)\nStatus: \(httpResponse.statusCode)\nBody: \(body)",
            kind: .success
          )
        }

        lastFailure = "\(url.absoluteString) returned \(httpResponse.statusCode)"
      } catch {
        lastFailure = "\(url.absoluteString) failed: \(error.localizedDescription)"
      }
    }

    throw APIError(
      message: lastFailure ?? "No health endpoint succeeded for \(baseURL.absoluteString)",
      code: "dev_health_ping_failed"
    )
  }

  private func pushPermissionFlowResult() async throws -> DevMenuResult {
    let pushService = pushServiceFactory()
    let granted = try await pushService.requestAuthorization()

    guard granted else {
      return DevMenuResult(
        title: "Push Permission",
        message: "Notification permission was denied or not granted.",
        kind: .warning
      )
    }

    remoteNotificationRegistrar()
    try await pushService.upsertUserDevice()

    return DevMenuResult(
      title: "Push Permission",
      message: "Notification permission granted. APNs registration requested.",
      kind: .success
    )
  }

  private func sendHeartbeatResult() async throws -> DevMenuResult {
    let metadata = DeviceMetadataPayload.current(pushToken: sessionStore.pushTokenHex)
    let payload = DevUserDeviceHeartbeatPayload(
      installId: sessionStore.installId,
      osVersion: metadata.osVersion,
      appVersion: metadata.appVersion,
      buildNumber: metadata.buildNumber,
      pushToken: sessionStore.pushTokenHex
    )

    let client = apiClientFactory()
    _ = try await client.request("user-devices/heartbeat", method: "POST", body: payload) as EmptyResponse

    return DevMenuResult(
      title: "Heartbeat Sent",
      message: "Sent heartbeat for install ID \(sessionStore.installId).",
      kind: .success
    )
  }

  private func copyDiagnosticsResult() -> DevMenuResult {
    let metadata = DeviceMetadataPayload.current(pushToken: sessionStore.pushTokenHex)
    let snapshot = [
      "timestamp=\(ISO8601DateFormatter().string(from: Date()))",
      "apiBaseURL=\(baseURLProvider().absoluteString)",
      "installId=\(sessionStore.installId)",
      "userId=\(sessionStore.user?.id ?? "none")",
      "sessionId=\(sessionStore.sessionId ?? "none")",
      "userDeviceId=\(sessionStore.userDeviceId ?? "none")",
      "pushToken=\(mask(sessionStore.pushTokenHex))",
      "appVersion=\(metadata.appVersion ?? "unknown")",
      "buildNumber=\(metadata.buildNumber ?? "unknown")",
      "osVersion=\(metadata.osVersion ?? "unknown")"
    ].joined(separator: "\n")

    pasteboardWriter(snapshot)

    return DevMenuResult(
      title: "Diagnostics Copied",
      message: "Snapshot copied to clipboard.",
      kind: .success
    )
  }

  private func mask(_ value: String?) -> String {
    guard let value, !value.isEmpty else {
      return "none"
    }

    if value.count <= 8 {
      return "***"
    }

    let start = value.prefix(4)
    let end = value.suffix(4)
    return "\(start)...\(end)"
  }
}

private struct DevUserDeviceHeartbeatPayload: Encodable {
  let installId: String
  let osVersion: String?
  let appVersion: String?
  let buildNumber: String?
  let pushToken: String?
}
