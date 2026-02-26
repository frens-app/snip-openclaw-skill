import SwiftUI

struct RootView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var activeAgentGrantCode: String?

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
    .onChange(of: sessionStore.pendingAgentGrantUserCode) { _, newValue in
      guard let newValue, sessionStore.isAuthenticated else {
        return
      }
      activeAgentGrantCode = newValue
    }
    .onChange(of: sessionStore.isAuthenticated) { _, isAuthenticated in
      guard isAuthenticated, let code = sessionStore.pendingAgentGrantUserCode else {
        return
      }
      activeAgentGrantCode = code
    }
    .sheet(item: Binding(
      get: {
        activeAgentGrantCode.map(AgentGrantSheetItem.init(code:))
      },
      set: { item in
        activeAgentGrantCode = item?.code
      }
    )) { item in
      AgentGrantConnectView(userCode: item.code) {
        sessionStore.clearPendingAgentGrantUserCode()
        activeAgentGrantCode = nil
      }
      .environmentObject(sessionStore)
    }
  }
}

private struct AgentGrantSheetItem: Identifiable {
  let code: String
  var id: String { code }
}

private struct AgentGrantConnectView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var grant: PendingAgentGrantDTO?
  @State private var isLoading = true
  @State private var isSubmitting = false
  @State private var statusMessage: String?
  @State private var isError = false

  let userCode: String
  let onDone: () -> Void

  var body: some View {
    NavigationStack {
      Group {
        if isLoading {
          ProgressView("Loading request...")
        } else if let grant {
          List {
            Section("Request") {
              row("Code", grant.userCode)
              row("Platform", grant.platform)
              row("Client", grant.clientName ?? "Unknown")
              row("Agent", grant.agentName ?? "Unknown")
              row("Device", grant.deviceName ?? "Unknown")
              row("Expires", formatDate(grant.expiresAt))
            }

            if let statusMessage {
              Section {
                Text(statusMessage)
                  .foregroundStyle(isError ? .red : .secondary)
              }
            }

            Section {
              Button("Approve") {
                Task { await respond(approve: true) }
              }
              .disabled(isSubmitting)

              Button("Deny", role: .destructive) {
                Task { await respond(approve: false) }
              }
              .disabled(isSubmitting)
            }
          }
          .overlay {
            if isSubmitting {
              ProgressView()
            }
          }
        } else {
          VStack(spacing: 12) {
            Text(statusMessage ?? "This connection code is invalid or expired.")
              .multilineTextAlignment(.center)
              .foregroundStyle(isError ? .red : .secondary)
            Button("Close") { onDone() }
          }
          .padding()
        }
      }
      .navigationTitle("Connect Agent")
      .toolbar {
        ToolbarItem(placement: .topBarTrailing) {
          Button("Close") { onDone() }
        }
      }
      .task {
        await loadGrant()
      }
    }
  }

  private func row(_ label: String, _ value: String) -> some View {
    HStack {
      Text(label)
      Spacer()
      Text(value).foregroundStyle(.secondary)
    }
  }

  private func formatDate(_ value: Date) -> String {
    let formatter = DateFormatter()
    formatter.dateStyle = .medium
    formatter.timeStyle = .short
    return formatter.string(from: value)
  }

  private func loadGrant() async {
    isLoading = true
    isError = false
    defer { isLoading = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      grant = try await client.request("v3/agent-grant/\(userCode)")
    } catch let error as APIError {
      isError = true
      statusMessage = error.code == "http_404"
        ? "This connection code is invalid or expired."
        : error.message
      grant = nil
    } catch {
      isError = true
      statusMessage = error.localizedDescription
      grant = nil
    }
  }

  private func respond(approve: Bool) async {
    guard !isSubmitting else {
      return
    }

    isSubmitting = true
    defer { isSubmitting = false }

    struct DecisionBody: Encodable {
      let userCode: String

      enum CodingKeys: String, CodingKey {
        case userCode = "user_code"
      }
    }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      if approve {
        let _: AgentGrantApprovalDTO = try await client.request(
          "v3/agent-grant/approve",
          method: "POST",
          body: DecisionBody(userCode: userCode)
        )
        statusMessage = "Approved. Your agent can now continue setup."
      } else {
        let _: EmptyResponse = try await client.request(
          "v3/agent-grant/deny",
          method: "POST",
          body: DecisionBody(userCode: userCode)
        )
        statusMessage = "Request denied."
      }
      isError = false
      grant = nil
      sessionStore.clearPendingAgentGrantUserCode()
    } catch let error as APIError {
      isError = true
      statusMessage = error.code == "http_404"
        ? "This connection code is invalid or expired."
        : error.message
    } catch {
      isError = true
      statusMessage = error.localizedDescription
    }
  }
}
