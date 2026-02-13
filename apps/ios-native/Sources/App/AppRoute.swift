import Foundation

enum AppRoute: Hashable {
  case home
  case profile
  case connections
  case tokens
  case tokenCreate
  case tokenSettings(String)
  case approvals
  case activity
}
