import SwiftUI
import UIKit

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

final class AppDelegate: NSObject, UIApplicationDelegate {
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
}

extension Notification.Name {
  static let didRegisterAPNSToken = Notification.Name("didRegisterAPNSToken")
}
