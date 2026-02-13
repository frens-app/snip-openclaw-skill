import SwiftUI

struct HomeView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var pendingApprovals: [ApprovalRequestDTO] = []
  @State private var isLoadingApprovals = false
  @State private var approvalsError: String?
  @State private var selectedApproval: ApprovalRequestDTO?
  @State private var isSubmittingApprovalDecision = false
  @State private var approvalDecisionError: String?
  @State private var agentPermissions: [AgentPermissionCardModel] = []
  @State private var isLoadingAgentPermissions = false
  @State private var agentPermissionsError: String?
  @State private var showTokenCreate = false
  @State private var showAllTokens = false
  @State private var selectedTokenId: SelectedTokenRoute?

  var body: some View {
    List {
      Section("Pending approvals") {
        pendingApprovalsSection
      }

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
      await loadHomeData()
    }
    .refreshable {
      await loadHomeData()
    }
    .sheet(item: $selectedApproval) { approval in
      approvalSheet(for: approval)
    }
  }

  @ViewBuilder
  private var pendingApprovalsSection: some View {
    if isLoadingApprovals && pendingApprovals.isEmpty {
      ProgressView("Loading pending approvals...")
    } else if let approvalsError {
      Text(approvalsError)
        .font(.footnote)
        .foregroundStyle(.red)
    } else if pendingApprovals.isEmpty {
      Text("No pending approvals.")
        .font(.subheadline)
        .foregroundStyle(.secondary)
    } else {
      ForEach(pendingApprovals) { approval in
        Button {
          approvalDecisionError = nil
          selectedApproval = approval
        } label: {
          HStack(spacing: 12) {
            Image(systemName: "checkmark.shield")
              .foregroundStyle(.orange)
            VStack(alignment: .leading, spacing: 4) {
              Text("\(approval.method.uppercased()) \(approval.endpoint)")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.primary)
                .lineLimit(2)
              Text(approval.createdAt, style: .relative)
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            Spacer()
            Image(systemName: "chevron.right")
              .font(.footnote.weight(.semibold))
              .foregroundStyle(.tertiary)
          }
          .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
      }
    }
  }

  @ViewBuilder
  private func approvalSheet(for approval: ApprovalRequestDTO) -> some View {
    VStack(alignment: .leading, spacing: 16) {
      Capsule()
        .fill(Color.secondary.opacity(0.25))
        .frame(width: 36, height: 5)
        .frame(maxWidth: .infinity)
        .padding(.top, 8)

      Text("Approval needed")
        .font(.headline)

      VStack(alignment: .leading, spacing: 8) {
        Label {
          Text("\(approval.method.uppercased()) \(approval.endpoint)")
            .font(.subheadline.weight(.semibold))
            .lineLimit(3)
        } icon: {
          Image(systemName: "network")
            .foregroundStyle(.secondary)
        }

        Label {
          Text("Requested \(approval.createdAt, style: .relative)")
            .font(.subheadline)
            .foregroundStyle(.secondary)
        } icon: {
          Image(systemName: "clock")
            .foregroundStyle(.secondary)
        }
      }

      if let approvalDecisionError {
        Text(approvalDecisionError)
          .font(.footnote)
          .foregroundStyle(.red)
      }

      HStack(spacing: 12) {
        Button {
          Task {
            await respond(to: approval, decision: .denied)
          }
        } label: {
          Text("Decline")
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.bordered)
        .tint(.red)
        .disabled(isSubmittingApprovalDecision)

        Button {
          Task {
            await respond(to: approval, decision: .approved)
          }
        } label: {
          if isSubmittingApprovalDecision {
            ProgressView()
              .frame(maxWidth: .infinity)
          } else {
            Text("Approve")
              .frame(maxWidth: .infinity)
          }
        }
        .buttonStyle(.borderedProminent)
        .disabled(isSubmittingApprovalDecision)
      }
      .padding(.top, 4)

      Spacer(minLength: 0)
    }
    .padding(.horizontal, 20)
    .presentationDetents([.height(290)])
    .presentationDragIndicator(.hidden)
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
  private func loadHomeData() async {
    await loadPendingApprovals()
    await loadAgentPermissions()
  }

  @MainActor
  private func loadPendingApprovals() async {
    isLoadingApprovals = true
    approvalsError = nil
    defer { isLoadingApprovals = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let list: ApprovalListDTO = try await client.request("approvals?status=PENDING&limit=10")
      pendingApprovals = list.data
    } catch {
      approvalsError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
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

  @MainActor
  private func respond(to approval: ApprovalRequestDTO, decision: ApprovalDecision) async {
    isSubmittingApprovalDecision = true
    approvalDecisionError = nil
    defer { isSubmittingApprovalDecision = false }

    struct ApprovalDecisionPayload: Encodable {
      let decision: String
    }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let _: ApprovalRequestDTO = try await client.request(
        "approvals/\(approval.id)/respond",
        method: "POST",
        body: ApprovalDecisionPayload(decision: decision.rawValue)
      )
      pendingApprovals.removeAll { $0.id == approval.id }
      selectedApproval = nil
    } catch {
      approvalDecisionError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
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
