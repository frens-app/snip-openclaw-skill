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

    let metadata = DeviceMetadataPayload.current(pushToken: pushToken ?? sessionStore.pushTokenHex)
    let payload = UserDeviceUpsertPayload(
      installId: sessionStore.installId,
      platform: "IOS",
      name: metadata.name,
      osVersion: metadata.osVersion,
      appVersion: metadata.appVersion,
      buildNumber: metadata.buildNumber,
      pushToken: pushToken ?? sessionStore.pushTokenHex
    )

    _ = try await apiClient.request(
      "user-devices/upsert",
      method: "POST",
      body: payload
    ) as EmptyResponse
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
}
