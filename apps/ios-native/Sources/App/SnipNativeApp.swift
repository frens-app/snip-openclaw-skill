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
          guard let route = notification.object as? PushNotificationRoute else {
            return
          }

          Task { @MainActor in
            sessionStore.queuePushRoute(route)
          }
        }
        .onReceive(NotificationCenter.default.publisher(for: .didReceiveAgentGrantDeepLink)) { notification in
          guard let userCode = notification.object as? String else {
            return
          }

          Task { @MainActor in
            sessionStore.queueAgentGrantUserCode(userCode)
          }
        }
        .onOpenURL { url in
          guard let code = AgentGrantDeepLinkParser.userCode(from: url) else {
            return
          }

          Task { @MainActor in
            sessionStore.queueAgentGrantUserCode(code)
          }
        }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { userActivity in
          guard
            let url = userActivity.webpageURL,
            let code = AgentGrantDeepLinkParser.userCode(from: url)
          else {
            return
          }

          Task { @MainActor in
            sessionStore.queueAgentGrantUserCode(code)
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
      _ = try await pushService().requestAuthorization()
    } catch {
      AppLogger.auth.error("APNS registration auth request failed: \(error.localizedDescription, privacy: .public)")
    }

    UIApplication.shared.registerForRemoteNotifications()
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
    let pushService = pushService()
    let metadata = DeviceMetadataPayload.current(pushToken: sessionStore.pushTokenHex)
    let payload = UserDeviceHeartbeatPayload(
      installId: sessionStore.installId,
      osVersion: metadata.osVersion,
      appVersion: metadata.appVersion,
      buildNumber: metadata.buildNumber,
      pushToken: sessionStore.pushTokenHex,
      notificationPermissionStatus: await pushService.currentNotificationPermissionStatus()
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
  let notificationPermissionStatus: NotificationPermissionStatusValue
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  @MainActor
  private lazy var deviceExecutionCoordinator = DeviceExecutionCoordinator(
    sessionStore: SessionStore()
  )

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

  func application(
    _ application: UIApplication,
    open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    guard let code = AgentGrantDeepLinkParser.userCode(from: url) else {
      return false
    }

    NotificationCenter.default.post(name: .didReceiveAgentGrantDeepLink, object: code)
    return true
  }

  func application(
    _ application: UIApplication,
    continue userActivity: NSUserActivity,
    restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void
  ) -> Bool {
    guard
      userActivity.activityType == NSUserActivityTypeBrowsingWeb,
      let url = userActivity.webpageURL,
      let code = AgentGrantDeepLinkParser.userCode(from: url)
    else {
      return false
    }

    NotificationCenter.default.post(name: .didReceiveAgentGrantDeepLink, object: code)
    return true
  }

  func application(
    _ application: UIApplication,
    didReceiveRemoteNotification userInfo: [AnyHashable: Any],
    fetchCompletionHandler completionHandler: @escaping (UIBackgroundFetchResult) -> Void
  ) {
    let payload = PushExecutionNotificationPayloadParser.parse(userInfo: userInfo)
    let requestId = payload?.requestId
    let stage = payload?.stage ?? "unknown"
    let appState = self.describeApplicationState(application.applicationState)
    AppLogger.approvals.info(
      "Device execution remote push received requestId=\(requestId ?? "nil", privacy: .public) stage=\(stage, privacy: .public) appState=\(appState, privacy: .public)"
    )
    Task { @MainActor in
      completionHandler(await handleDeviceExecutionRequestIfNeeded(requestId: requestId))
    }
  }

  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    if let payload = PushNotificationPayloadParser.parse(userInfo: notification.request.content.userInfo) {
      let route = PushNotificationRoute(requestId: payload.requestId, approvalRequestId: payload.approvalRequestId)
      Task { @MainActor in
        NotificationCenter.default.post(name: .didReceiveForegroundPushNotification, object: route)
      }
    }
    completionHandler([.banner, .sound])
  }

  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let userInfo = response.notification.request.content.userInfo
    if let payload = PushExecutionNotificationPayloadParser.parse(userInfo: userInfo) {
      AppLogger.approvals.info(
        "Device execution notification tapped requestId=\(payload.requestId, privacy: .public) stage=\(payload.stage ?? "unknown", privacy: .public)"
      )
      Task { @MainActor in
        _ = await handleDeviceExecutionRequestIfNeeded(requestId: payload.requestId)
      }
      completionHandler()
      return
    }

    if let payload = PushNotificationPayloadParser.parse(userInfo: userInfo) {
      let route = PushNotificationRoute(requestId: payload.requestId, approvalRequestId: payload.approvalRequestId)
      Task { @MainActor in
        NotificationCenter.default.post(name: .didTapPushNotification, object: route)
      }
    }
    completionHandler()
  }

  @MainActor
  private func handleDeviceExecutionRequestIfNeeded(requestId: String?) async -> UIBackgroundFetchResult {
    guard let requestId else {
      AppLogger.approvals.debug("Device execution handler ignored push without requestId")
      return .noData
    }

    AppLogger.approvals.info("Device execution handler start requestId=\(requestId, privacy: .public)")
    do {
      let handled = try await deviceExecutionCoordinator.handleExecutionRequest(requestId: requestId)
      AppLogger.approvals.info(
        "Device execution handler finished requestId=\(requestId, privacy: .public) handled=\(handled, privacy: .public)"
      )
      return handled ? .newData : .noData
    } catch {
      AppLogger.approvals.error(
        "Device execution handler failed requestId=\(requestId, privacy: .public) error=\(error.localizedDescription, privacy: .public)"
      )
      return .failed
    }
  }

  private func describeApplicationState(_ state: UIApplication.State) -> String {
    switch state {
    case .active:
      return "active"
    case .inactive:
      return "inactive"
    case .background:
      return "background"
    @unknown default:
      return "unknown"
    }
  }
}

extension Notification.Name {
  static let didRegisterAPNSToken = Notification.Name("didRegisterAPNSToken")
  static let didTapPushNotification = Notification.Name("didTapPushNotification")
  static let didReceiveForegroundPushNotification = Notification.Name("didReceiveForegroundPushNotification")
  static let didReceiveAgentGrantDeepLink = Notification.Name("didReceiveAgentGrantDeepLink")
}

private enum AgentGrantDeepLinkParser {
  static func userCode(from url: URL) -> String? {
    let code: String?
    if url.scheme?.lowercased() == "snip" {
      let pathComponents = url.pathComponents.filter { $0 != "/" }
      if url.host?.lowercased() == "connect", let first = pathComponents.first {
        code = first
      } else if pathComponents.count >= 2, pathComponents[0].lowercased() == "connect" {
        code = pathComponents[1]
      } else {
        code = nil
      }
    } else if
      url.scheme?.lowercased() == "https",
      let host = url.host?.lowercased(),
      AppConfig.publicAppLinkHosts.contains(host)
    {
      let pathComponents = url.pathComponents.filter { $0 != "/" }
      if pathComponents.count >= 2, pathComponents[0].lowercased() == "connect" {
        code = pathComponents[1]
      } else {
        code = nil
      }
    } else {
      code = nil
    }

    guard let code, code.range(of: #"^\d{8}$"#, options: .regularExpression) != nil else {
      return nil
    }
    return code
  }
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

    guard let type = data["type"] as? String, type == "proxy_request_approval" else {
      return nil
    }

    guard let requestId = data["requestId"] as? String, !requestId.isEmpty else {
      return nil
    }

    let approvalRequestId = data["approvalRequestId"] as? String
    return PushNotificationPayload(requestId: requestId, approvalRequestId: approvalRequestId)
  }
}

private struct PushExecutionNotificationPayload {
  let requestId: String
  let stage: String?
}

private enum PushExecutionNotificationPayloadParser {
  static func parse(userInfo: [AnyHashable: Any]) -> PushExecutionNotificationPayload? {
    guard let data = userInfo["data"] as? [AnyHashable: Any] else {
      return nil
    }

    guard let type = data["type"] as? String, type == "proxy_request_execute" else {
      return nil
    }

    guard let requestId = data["requestId"] as? String, !requestId.isEmpty else {
      return nil
    }

    return PushExecutionNotificationPayload(requestId: requestId, stage: data["stage"] as? String)
  }
}

@MainActor
private final class DeviceExecutionCoordinator {
  private let sessionStore: SessionStore
  private let remindersService = RemindersExecutionService()

  init(sessionStore: SessionStore) {
    self.sessionStore = sessionStore
  }

  func handleExecutionRequest(requestId: String) async throws -> Bool {
    let isAuthenticated = self.sessionStore.isAuthenticated
    let userDeviceId = self.sessionStore.userDeviceId ?? "nil"
    let sessionId = self.sessionStore.sessionId ?? "nil"
    AppLogger.approvals.info(
      "DeviceExecutionCoordinator start requestId=\(requestId, privacy: .public) isAuthenticated=\(isAuthenticated, privacy: .public) userDeviceId=\(userDeviceId, privacy: .public) sessionId=\(sessionId, privacy: .public)"
    )

    guard isAuthenticated else {
      AppLogger.approvals.info(
        "DeviceExecutionCoordinator skipped requestId=\(requestId, privacy: .public) reason=not_authenticated"
      )
      return false
    }

    let client = APIClient(tokenProvider: sessionStore)
    let request: DeviceExecutionRequestDTO
    AppLogger.approvals.info(
      "DeviceExecutionCoordinator fetching execution request payload requestId=\(requestId, privacy: .public)"
    )
    do {
      request = try await client.request("device-execution/requests/\(requestId)")
    } catch let apiError as APIError {
      // Treat conflict/not-found/forbidden as no-op; request may already be resolved.
      if ["http_403", "http_404", "http_409"].contains(apiError.code ?? "") {
        AppLogger.approvals.info(
          "DeviceExecutionCoordinator payload fetch ignored requestId=\(requestId, privacy: .public) code=\(apiError.code ?? "unknown", privacy: .public) message=\(apiError.message, privacy: .public)"
        )
        return false
      }
      AppLogger.approvals.error(
        "DeviceExecutionCoordinator payload fetch failed requestId=\(requestId, privacy: .public) code=\(apiError.code ?? "unknown", privacy: .public) message=\(apiError.message, privacy: .public)"
      )
      throw apiError
    }

    AppLogger.approvals.info(
      "DeviceExecutionCoordinator payload fetch success requestId=\(requestId, privacy: .public) operationKey=\(request.operationKey, privacy: .public) method=\((request.method ?? "nil"), privacy: .public) requestUrl=\((request.requestUrl ?? "nil"), privacy: .public)"
    )
    let unsupportedOperationReason = "Operation key is not supported by this app version"

    struct DeviceExecutionResultPayload: Encodable {
      let result: String
      let resultReason: String
      let requestUrl: String?
      let responseBodyJson: String?
    }

    do {
      AppLogger.approvals.info(
        "DeviceExecutionCoordinator reminders execution start requestId=\(requestId, privacy: .public)"
      )
      let result = try await remindersService.execute(
        operationKey: request.operationKey,
        requestBodyValue: request.requestBody
      )

      AppLogger.approvals.info(
        "DeviceExecutionCoordinator reminders execution success requestId=\(requestId, privacy: .public) result=\(result.result, privacy: .public) resultReason=\(result.resultReason, privacy: .public)"
      )

      let payload = DeviceExecutionResultPayload(
        result: result.result,
        resultReason: result.resultReason,
        requestUrl: result.requestUrl,
        responseBodyJson: result.responseBodyJson
      )

      AppLogger.approvals.info(
        "DeviceExecutionCoordinator posting execution result requestId=\(requestId, privacy: .public) result=\(payload.result, privacy: .public)"
      )
      _ = try await client.request(
        "device-execution/requests/\(request.requestId)/result",
        method: "POST",
        body: payload
      ) as EmptyResponse

      AppLogger.approvals.info(
        "DeviceExecutionCoordinator posted execution result requestId=\(requestId, privacy: .public) result=\(payload.result, privacy: .public)"
      )
      return true
    } catch {
      AppLogger.approvals.error(
        "DeviceExecutionCoordinator reminders execution failed requestId=\(requestId, privacy: .public) error=\((error as? LocalizedError)?.errorDescription ?? error.localizedDescription, privacy: .public)"
      )
      let isUnsupportedOperation = (error as? APIError)?.code == "ios_reminders_unsupported"
      let payload = DeviceExecutionResultPayload(
        result: isUnsupportedOperation ? "UNSUPPORTED_OPERATION" : "UPSTREAM_ERROR",
        resultReason: isUnsupportedOperation
          ? unsupportedOperationReason
          : (error as? LocalizedError)?.errorDescription ?? error.localizedDescription,
        requestUrl: request.requestUrl,
        responseBodyJson: nil
      )

      do {
        _ = try await client.request(
          "device-execution/requests/\(request.requestId)/result",
          method: "POST",
          body: payload
        ) as EmptyResponse
        AppLogger.approvals.info(
          "DeviceExecutionCoordinator posted failure result requestId=\(requestId, privacy: .public) result=\(payload.result, privacy: .public)"
        )
      } catch {
        AppLogger.approvals.error(
          "DeviceExecutionCoordinator failed to post failure result requestId=\(requestId, privacy: .public) error=\((error as? LocalizedError)?.errorDescription ?? error.localizedDescription, privacy: .public)"
        )
      }
      return true
    }
  }
}
