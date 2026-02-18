import Foundation

enum AppRoute: Hashable {
  case home
  case profile
  case connections
  case connectionSettings(String)
  case tokens
  case tokenCreate
  case tokenSettings(String)
  case approvals
  case activity
}
