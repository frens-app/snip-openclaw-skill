import Foundation

enum AppRoute: Hashable {
  case home
  case profile
  case connections
  case connectionSettings(String)
  case agentClients
  case agentClientCreate
  case agentClientSettings(String)
  case approvals
  case activity
}
