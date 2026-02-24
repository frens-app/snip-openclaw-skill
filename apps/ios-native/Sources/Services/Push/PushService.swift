import Foundation
import UserNotifications

@MainActor
final class PushService: NSObject, ObservableObject {
  private let apiClient: APIClient
  private let sessionStore: SessionStore

  init(apiClient: APIClient, sessionStore: SessionStore) {
    self.apiClient = apiClient
    self.sessionStore = sessionStore
  }

  func requestAuthorization() async throws -> Bool {
    try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
  }

  func registerDevice(token: Data) async throws {
    let hexToken = token.map { String(format: "%02.2hhx", $0) }.joined()
    sessionStore.updatePushTokenHex(hexToken)
    try await upsertUserDevice(pushToken: hexToken)
  }

  func upsertUserDevice(pushToken: String? = nil) async throws {
    guard sessionStore.isAuthenticated else {
      return
    }

    let notificationPermissionStatus = await currentNotificationPermissionStatus()
    let metadata = DeviceMetadataPayload.current(pushToken: pushToken ?? sessionStore.pushTokenHex)
    let payload = UserDeviceUpsertPayload(
      installId: sessionStore.installId,
      platform: "IOS",
      name: metadata.name,
      osVersion: metadata.osVersion,
      appVersion: metadata.appVersion,
      buildNumber: metadata.buildNumber,
      pushToken: pushToken ?? sessionStore.pushTokenHex,
      notificationPermissionStatus: notificationPermissionStatus
    )

    _ = try await apiClient.request(
      "user-devices/upsert",
      method: "POST",
      body: payload
    ) as EmptyResponse
  }

  nonisolated func currentNotificationPermissionStatus() async -> NotificationPermissionStatusValue {
    await withCheckedContinuation { continuation in
      UNUserNotificationCenter.current().getNotificationSettings { settings in
        continuation.resume(returning: Self.mapNotificationPermissionStatus(settings.authorizationStatus))
      }
    }
  }

  nonisolated private static func mapNotificationPermissionStatus(
    _ status: UNAuthorizationStatus
  ) -> NotificationPermissionStatusValue {
    switch status {
    case .authorized, .provisional, .ephemeral:
      return .enabled
    case .denied:
      return .disabled
    case .notDetermined:
      return .unknown
    @unknown default:
      return .unknown
    }
  }
}

private struct UserDeviceUpsertPayload: Encodable {
  let installId: String
  let platform: String
  let name: String?
  let osVersion: String?
  let appVersion: String?
  let buildNumber: String?
  let pushToken: String?
  let notificationPermissionStatus: NotificationPermissionStatusValue
}
