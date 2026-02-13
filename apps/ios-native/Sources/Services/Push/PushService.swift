import Foundation
import UserNotifications

@MainActor
final class PushService: NSObject, ObservableObject {
  private let apiClient: APIClient

  init(apiClient: APIClient) {
    self.apiClient = apiClient
  }

  func requestAuthorization() async throws -> Bool {
    try await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
  }

  func registerDevice(token: Data) async throws {
    let hexToken = token.map { String(format: "%02.2hhx", $0) }.joined()
    _ = try await apiClient.request(
      "devices/register",
      method: "POST",
      body: ["platform": "ios", "pushToken": hexToken]
    ) as EmptyResponse
  }
}
