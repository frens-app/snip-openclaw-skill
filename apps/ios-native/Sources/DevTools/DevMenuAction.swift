import Foundation

enum DevMenuAction: String, CaseIterable, Identifiable {
  case sessionMetadata
  case clearSession
  case healthPing
  case pushPermissionFlow
  case sendHeartbeat
  case copyDiagnostics

  var id: String { rawValue }

  var title: String {
    switch self {
    case .sessionMetadata:
      return "Show Session Metadata"
    case .clearSession:
      return "Clear Session"
    case .healthPing:
      return "Run Health Ping"
    case .pushPermissionFlow:
      return "Run Push Permission Flow"
    case .sendHeartbeat:
      return "Send Device Heartbeat"
    case .copyDiagnostics:
      return "Copy Diagnostics Snapshot"
    }
  }

  var subtitle: String {
    switch self {
    case .sessionMetadata:
      return "Inspect IDs and masked token values"
    case .clearSession:
      return "Sign out local device state immediately"
    case .healthPing:
      return "Check backend reachability from this device"
    case .pushPermissionFlow:
      return "Request notification permission and register"
    case .sendHeartbeat:
      return "Send heartbeat to user-devices/heartbeat"
    case .copyDiagnostics:
      return "Copy app and session snapshot to clipboard"
    }
  }

  var systemImage: String {
    switch self {
    case .sessionMetadata:
      return "person.text.rectangle"
    case .clearSession:
      return "trash"
    case .healthPing:
      return "network"
    case .pushPermissionFlow:
      return "bell.badge"
    case .sendHeartbeat:
      return "waveform.path.ecg"
    case .copyDiagnostics:
      return "doc.on.doc"
    }
  }
}
