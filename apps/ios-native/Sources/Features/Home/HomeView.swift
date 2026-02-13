import SwiftUI

struct HomeView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var agentPermissions: [AgentPermissionCardModel] = []
  @State private var isLoadingAgentPermissions = false
  @State private var agentPermissionsError: String?
  @State private var showTokenCreate = false
  @State private var showAllTokens = false
  @State private var selectedTokenId: SelectedTokenRoute?

  var body: some View {
    List {
      Section("Agents with access") {
        agentPermissionsSection
          .listRowBackground(Color.clear)
          .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
          .listRowSeparator(.hidden)
      }

      Section("Workspace") {
        NavigationLink(value: AppRoute.connections) {
          Label("Connections", systemImage: "link")
        }
        NavigationLink(value: AppRoute.tokens) {
          Label("Agent Tokens", systemImage: "key")
        }
        NavigationLink(value: AppRoute.approvals) {
          Label("Approvals", systemImage: "checkmark.shield")
        }
        NavigationLink(value: AppRoute.activity) {
          Label("Activity", systemImage: "clock.arrow.circlepath")
        }
      }
    }
    .navigationTitle("Home")
    .toolbar {
      ToolbarItem(placement: .topBarTrailing) {
        NavigationLink(value: AppRoute.profile) {
          ProfileAvatar(label: profileInitial)
        }
        .buttonStyle(.plain)
        .offset(y: -1)
      }
    }
    .task {
      await loadAgentPermissions()
    }
    .refreshable {
      await loadAgentPermissions()
    }
  }

  @ViewBuilder
  private var agentPermissionsSection: some View {
    let previewTokens = Array(agentPermissions.prefix(3))
    let collectionItems = [AgentsAccessItem.create] + previewTokens.map { AgentsAccessItem.token($0) }
    let cardWidth = max(140, (UIScreen.main.bounds.width - 56) * 0.5)
    let rowCount = Int(ceil(Double(collectionItems.count) / 2.0))
    let collectionHeight = CGFloat(rowCount) * cardWidth + CGFloat(max(0, rowCount - 1)) * 12

    VStack(alignment: .leading, spacing: 12) {
      if isLoadingAgentPermissions && agentPermissions.isEmpty {
        ProgressView("Loading agent permissions...")
          .padding(.horizontal, 2)
      } else if let agentPermissionsError {
        Text(agentPermissionsError)
          .font(.footnote)
          .foregroundStyle(.red)
          .padding(.horizontal, 2)
      } else if previewTokens.isEmpty {
        AgentsAccessCollectionView(items: [.create]) { selection in
          handleSelection(selection)
        }
        .frame(height: cardWidth)
      } else {
        AgentsAccessCollectionView(items: collectionItems) { selection in
          handleSelection(selection)
        }
        .frame(height: collectionHeight)
      }

      if agentPermissions.count > 3 {
        Button {
          showAllTokens = true
        } label: {
          Text("See all")
            .font(.subheadline.weight(.semibold))
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 8)
    .navigationDestination(isPresented: $showTokenCreate) {
      TokenCreateView()
    }
    .navigationDestination(isPresented: $showAllTokens) {
      TokensView()
    }
    .navigationDestination(item: $selectedTokenId) { route in
      TokenSettingsView(tokenId: route.id)
    }
  }

  @MainActor
  private func loadAgentPermissions() async {
    isLoadingAgentPermissions = true
    agentPermissionsError = nil
    defer { isLoadingAgentPermissions = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let tokens: [AgentTokenDTO] = try await client.request("tokens")

      agentPermissions = tokens
        .filter { !$0.isRevoked }
        .map { token in
          AgentPermissionCardModel(
            id: token.id,
            agentName: token.label,
            connectedAt: token.createdAt,
            lastUsedAt: token.lastUsedAt
          )
        }
    } catch {
      agentPermissionsError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  private func handleSelection(_ selection: AgentsAccessSelection) {
    switch selection {
    case .create:
      showTokenCreate = true
    case .token(let id):
      selectedTokenId = SelectedTokenRoute(id: id)
    }
  }

  private var profileInitial: String {
    let email = sessionStore.user?.email ?? "U"
    guard let first = email.first else {
      return "U"
    }
    return String(first).uppercased()
  }
}

struct AgentPermissionCardModel: Identifiable, Hashable {
  let id: String
  let agentName: String
  let connectedAt: Date
  let lastUsedAt: Date?
}

private struct SelectedTokenRoute: Identifiable, Hashable {
  let id: String
}

private struct ProfileAvatar: View {
  let label: String

  var body: some View {
    ZStack {
      Circle()
        .fill(Color(red: 0.12, green: 0.45, blue: 0.96))
        .frame(width: 34, height: 34)
      Text(label)
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.white)
    }
  }
}
