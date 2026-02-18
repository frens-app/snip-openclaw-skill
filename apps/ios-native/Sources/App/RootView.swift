import SwiftUI

struct RootView: View {
  @EnvironmentObject private var sessionStore: SessionStore

  var body: some View {
    NavigationStack {
      Group {
        if sessionStore.isAuthenticated {
          HomeView()
        } else {
          AuthView()
        }
      }
      .navigationDestination(for: AppRoute.self) { route in
        switch route {
        case .home:
          HomeView()
        case .profile:
          ProfileView()
        case .connections:
          ConnectionsView()
        case .connectionSettings(let connectionId):
          ConnectionSettingsView(connectionId: connectionId)
        case .tokens:
          TokensView()
        case .tokenCreate:
          TokenCreateView()
        case .tokenSettings(let tokenId):
          TokenSettingsView(tokenId: tokenId)
        case .approvals:
          ApprovalsView()
        case .activity:
          ActivityView()
        }
      }
    }
  }
}
