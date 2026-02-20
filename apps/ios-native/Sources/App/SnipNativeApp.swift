import SwiftUI
import UIKit
@preconcurrency import UserNotifications

@main
struct SnipNativeApp: App {
  @Environment(\.scenePhase) private var scenePhase
  @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
  @StateObject private var sessionStore = SessionStore()

  var body: some Scene {
    WindowGroup {
      RootView()
        .environmentObject(sessionStore)
        .onReceive(NotificationCenter.default.publisher(for: .didRegisterAPNSToken)) { notification in
          guard let token = notification.object as? Data else {
            return
          }

          Task { @MainActor in
            await registerAPNSToken(token)
          }
        }
        .onReceive(NotificationCenter.default.publisher(for: .didTapPushNotification)) { notification in
          guard
            let userInfo = notification.object as? [AnyHashable: Any],
            let payload = PushNotificationPayloadParser.parse(userInfo: userInfo)
          else {
            return
          }

          sessionStore.queuePushRoute(
            PushNotificationRoute(requestId: payload.requestId, approvalRequestId: payload.approvalRequestId)
          )
        }
        .onChange(of: sessionStore.isAuthenticated) { _, isAuthenticated in
          guard isAuthenticated else {
            return
          }

          Task { @MainActor in
            await syncUserDevice()
            await sendHeartbeat()
            await registerForPushNotifications()
          }
        }
        .onChange(of: scenePhase) { _, phase in
          guard sessionStore.isAuthenticated else {
            return
          }

          switch phase {
          case .active:
            Task { @MainActor in
              await sendHeartbeat()
              await registerForPushNotifications()
            }
          case .background:
            Task { @MainActor in
              await sendHeartbeat()
            }
          default:
            break
          }
        }
    }
  }

  @MainActor
  private func pushService() -> PushService {
    PushService(apiClient: APIClient(tokenProvider: sessionStore), sessionStore: sessionStore)
  }

  @MainActor
  private func registerForPushNotifications() async {
    do {
      let granted = try await pushService().requestAuthorization()
      guard granted else {
        return
      }

      UIApplication.shared.registerForRemoteNotifications()
    } catch {
      AppLogger.auth.error("APNS registration auth request failed: \(error.localizedDescription, privacy: .public)")
    }
  }

  @MainActor
  private func registerAPNSToken(_ token: Data) async {
    do {
      try await pushService().registerDevice(token: token)
    } catch {
      AppLogger.auth.error("APNS token upsert failed: \(error.localizedDescription, privacy: .public)")
    }
  }

  @MainActor
  private func syncUserDevice() async {
    do {
      try await pushService().upsertUserDevice()
    } catch {
      AppLogger.auth.error("User device upsert failed: \(error.localizedDescription, privacy: .public)")
    }
  }

  @MainActor
  private func sendHeartbeat() async {
    let metadata = DeviceMetadataPayload.current(pushToken: sessionStore.pushTokenHex)
    let payload = UserDeviceHeartbeatPayload(
      installId: sessionStore.installId,
      osVersion: metadata.osVersion,
      appVersion: metadata.appVersion,
      buildNumber: metadata.buildNumber,
      pushToken: sessionStore.pushTokenHex
    )

    do {
      let client = APIClient(tokenProvider: sessionStore)
      _ = try await client.request("user-devices/heartbeat", method: "POST", body: payload) as EmptyResponse
    } catch {
      await syncUserDevice()
    }
  }
}

private struct UserDeviceHeartbeatPayload: Encodable {
  let installId: String
  let osVersion: String?
  let appVersion: String?
  let buildNumber: String?
  let pushToken: String?
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    UNUserNotificationCenter.current().delegate = self
    return true
  }

  func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    NotificationCenter.default.post(name: .didRegisterAPNSToken, object: deviceToken)
  }

  func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    AppLogger.auth.error("APNS device token registration failed: \(error.localizedDescription, privacy: .public)")
  }

  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    NotificationCenter.default.post(
      name: .didReceiveForegroundPushNotification,
      object: notification.request.content.userInfo
    )
    completionHandler([.banner, .sound])
  }

  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    NotificationCenter.default.post(name: .didTapPushNotification, object: response.notification.request.content.userInfo)
    completionHandler()
  }
}

extension Notification.Name {
  static let didRegisterAPNSToken = Notification.Name("didRegisterAPNSToken")
  static let didTapPushNotification = Notification.Name("didTapPushNotification")
  static let didReceiveForegroundPushNotification = Notification.Name("didReceiveForegroundPushNotification")
}

private struct PushNotificationPayload {
  let requestId: String
  let approvalRequestId: String?
}

private enum PushNotificationPayloadParser {
  static func parse(userInfo: [AnyHashable: Any]) -> PushNotificationPayload? {
    guard let data = userInfo["data"] as? [AnyHashable: Any] else {
      return nil
    }

    guard let requestId = data["requestId"] as? String, !requestId.isEmpty else {
      return nil
    }

    let approvalRequestId = data["approvalRequestId"] as? String
    return PushNotificationPayload(requestId: requestId, approvalRequestId: approvalRequestId)
  }
}
