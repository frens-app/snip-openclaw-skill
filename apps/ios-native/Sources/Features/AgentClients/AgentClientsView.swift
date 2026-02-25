import SwiftUI

struct AgentClientsView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var clients: [AgentClientDTO] = []
  @State private var isLoading = false
  @State private var errorMessage: String?

  private static let relativeFormatter: RelativeDateTimeFormatter = {
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .full
    return formatter
  }()

  var body: some View {
    List {
      if isLoading && clients.isEmpty {
        ProgressView("Loading agent clients...")
      } else if let errorMessage {
        Text(errorMessage)
          .foregroundStyle(.red)
      } else if clients.isEmpty {
        Text("No agent clients yet.")
          .foregroundStyle(.secondary)
      } else {
        ForEach(clients) { client in
          NavigationLink(value: AppRoute.agentClientSettings(client.id)) {
            VStack(alignment: .leading, spacing: 4) {
              Text(client.label)
                .font(.headline)
              Text("Connected \(relativeDate(client.createdAt))")
                .font(.caption)
                .foregroundStyle(.secondary)
              Text("Last used \(client.lastUsedAt.map(relativeDate) ?? "never")")
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            .padding(.vertical, 2)
          }
        }
      }
    }
    .navigationTitle("Agent Clients")
    .task {
      await loadAgentClients()
    }
    .refreshable {
      await loadAgentClients()
    }
  }

  @MainActor
  private func loadAgentClients() async {
    isLoading = true
    errorMessage = nil
    defer { isLoading = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let allClients: [AgentClientDTO] = try await client.request("agents")
      clients = allClients.filter { !$0.isRevoked }
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  private func relativeDate(_ date: Date) -> String {
    Self.relativeFormatter.localizedString(for: date, relativeTo: Date())
  }
}
