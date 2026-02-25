import SwiftUI

struct ConnectionSettingsView: View {
  @EnvironmentObject private var sessionStore: SessionStore

  let connectionId: String

  @State private var connection: ConnectionDTO?
  @State private var isLoading = false
  @State private var isRevoking = false
  @State private var errorMessage: String?
  @State private var showRevokeConfirmation = false

  private static let dateFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.dateStyle = .medium
    formatter.timeStyle = .short
    return formatter
  }()

  var body: some View {
    List {
      if isLoading && connection == nil {
        ProgressView("Loading connection settings...")
      } else if let errorMessage {
        Text(errorMessage)
          .foregroundStyle(.red)
      } else if let connection {
        Section("Connection") {
          row("Service", connection.apiName)
          row("Slug", connection.apiSlug)
          row("Status", statusLabel(for: connection))
          row("Connected", formatDate(connection.createdAt))
          row("Updated", formatDate(connection.updatedAt))
          row("Revoked", connection.revokedAt.map(formatDate) ?? "No")
          row("Disabled", connection.disabledAt.map(formatDate) ?? "No")
        }

        Section("Scopes") {
          if connection.scopes.isEmpty {
            Text("No scopes")
              .foregroundStyle(.secondary)
          } else {
            ForEach(connection.scopes, id: \.self) { scope in
              Text(scope)
            }
          }
        }

        Section("Actions") {
          Button("Revoke connection", role: .destructive) {
            showRevokeConfirmation = true
          }
          .disabled(isRevoking || !connection.isActive)

          if isRevoking {
            ProgressView("Revoking...")
          }
        }
      }
    }
    .navigationTitle("Connection Settings")
    .task {
      await loadConnection()
    }
    .refreshable {
      await loadConnection()
    }
    .confirmationDialog(
      "Revoke this connection?",
      isPresented: $showRevokeConfirmation,
      titleVisibility: .visible
    ) {
      Button("Revoke connection", role: .destructive) {
        Task {
          await revokeConnection()
        }
      }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text("This revokes provider access for Google and disables this connection in Snip.")
    }
  }

  @MainActor
  private func loadConnection() async {
    isLoading = true
    errorMessage = nil
    defer { isLoading = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      connection = try await client.request("connections/\(connectionId)")
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func revokeConnection() async {
    isRevoking = true
    errorMessage = nil
    defer { isRevoking = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let _: EmptyResponse = try await client.request("connections/\(connectionId)/revoke", method: "POST")
      await loadConnection()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  private func row(_ title: String, _ value: String) -> some View {
    HStack {
      Text(title)
      Spacer()
      Text(value)
        .foregroundStyle(.secondary)
        .multilineTextAlignment(.trailing)
    }
  }

  private func formatDate(_ date: Date) -> String {
    Self.dateFormatter.string(from: date)
  }

  private func statusLabel(for connection: ConnectionDTO) -> String {
    if connection.credentialStatus == "NEEDS_REAUTH" {
      return "Needs Reauthorization"
    }

    if connection.isActive {
      return "Active"
    }

    if connection.status == "REVOKED" || connection.revokedAt != nil {
      return "Revoked"
    }

    if connection.disabledAt != nil {
      return "Disabled"
    }

    return connection.status
  }
}
