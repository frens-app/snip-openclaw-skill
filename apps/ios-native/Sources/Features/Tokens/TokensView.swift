import SwiftUI

struct TokensView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var tokens: [AgentTokenDTO] = []
  @State private var isLoading = false
  @State private var errorMessage: String?

  private static let relativeFormatter: RelativeDateTimeFormatter = {
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .full
    return formatter
  }()

  var body: some View {
    List {
      if isLoading && tokens.isEmpty {
        ProgressView("Loading agent tokens...")
      } else if let errorMessage {
        Text(errorMessage)
          .foregroundStyle(.red)
      } else if tokens.isEmpty {
        Text("No tokens yet.")
          .foregroundStyle(.secondary)
      } else {
        ForEach(tokens) { token in
          NavigationLink(value: AppRoute.tokenSettings(token.id)) {
            VStack(alignment: .leading, spacing: 4) {
              Text(token.label)
                .font(.headline)
              Text("Connected \(relativeDate(token.createdAt))")
                .font(.caption)
                .foregroundStyle(.secondary)
              Text("Last used \(token.lastUsedAt.map(relativeDate) ?? "never")")
                .font(.caption)
                .foregroundStyle(.secondary)
            }
            .padding(.vertical, 2)
          }
        }
      }
    }
    .navigationTitle("Agent Tokens")
    .task {
      await loadTokens()
    }
    .refreshable {
      await loadTokens()
    }
  }

  @MainActor
  private func loadTokens() async {
    isLoading = true
    errorMessage = nil
    defer { isLoading = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let allTokens: [AgentTokenDTO] = try await client.request("tokens")
      tokens = allTokens.filter { !$0.isRevoked }
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  private func relativeDate(_ date: Date) -> String {
    Self.relativeFormatter.localizedString(for: date, relativeTo: Date())
  }
}
