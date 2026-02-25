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
        case .agentClients:
          AgentClientsView()
        case .agentClientCreate:
          AgentClientCreateView()
        case .agentClientSettings(let clientId):
          AgentClientSettingsView(clientId: clientId)
        case .approvals:
          ApprovalsView()
        case .activity:
          ActivityView()
        }
      }
    }
  }
}
