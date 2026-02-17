import SwiftUI
import UIKit

struct TokenSettingsView: View {
  @EnvironmentObject private var sessionStore: SessionStore

  let tokenId: String

  @State private var detail: AgentTokenDetailDTO?
  @State private var isLoading = false
  @State private var isRevoking = false
  @State private var errorMessage: String?
  @State private var copiedMessage: String?
  @State private var showRevokeConfirmation = false

  private static let dateFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.dateStyle = .medium
    formatter.timeStyle = .short
    return formatter
  }()

  var body: some View {
    List {
      if isLoading && detail == nil {
        ProgressView("Loading token settings...")
      } else if let errorMessage {
        Text(errorMessage)
          .foregroundStyle(.red)
      } else if let detail {
        Section("Token") {
          row("Label", detail.label)
          row("Platform", detail.platform ?? "Unknown")
          row("Max req / hour", detail.maxRequestsPerHour.map(String.init) ?? "120")
          row("Connected", formatDate(detail.createdAt))
          row("Expires", detail.expiresAt.map(formatDate) ?? "Never")
          row("Status", detail.isRevoked ? "Revoked" : "Active")
        }

        Section("Actions") {
          Button("Copy token") {
            UIPasteboard.general.string = detail.token
            copiedMessage = "Token copied to clipboard."
          }

          Button("Revoke token", role: .destructive) {
            showRevokeConfirmation = true
          }
          .disabled(detail.isRevoked || isRevoking)

          if let copiedMessage {
            Text(copiedMessage)
              .font(.footnote)
              .foregroundStyle(.secondary)
          }
        }

        Section("Permissions") {
          if detail.permissions.isEmpty {
            Text("No permissions configured")
              .foregroundStyle(.secondary)
          } else {
            ForEach(detail.permissions) { permission in
              VStack(alignment: .leading, spacing: 4) {
                Text("\(permission.method) \(permission.endpointSlug)")
                  .font(.subheadline.weight(.semibold))
                Text("API: \(permission.apiName ?? permission.apiSlug)")
                  .font(.caption)
                  .foregroundStyle(.secondary)
                Text("Mode: \(permission.approvalMode)")
                  .font(.caption)
                  .foregroundStyle(.secondary)
                if let expiresAt = permission.expiresAt {
                  Text("Permission expires: \(formatDate(expiresAt))")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
              }
              .padding(.vertical, 2)
            }
          }
        }

        Section("Recent usage") {
          if detail.recentRequests.isEmpty {
            Text("No recent usage")
              .foregroundStyle(.secondary)
          } else {
            ForEach(detail.recentRequests) { request in
              VStack(alignment: .leading, spacing: 4) {
                Text("\(request.method) \(request.requestUrl)")
                  .font(.subheadline.weight(.semibold))
                Text("Result: \(request.result)")
                  .font(.caption)
                  .foregroundStyle(.secondary)
                Text(formatDate(request.createdAt))
                  .font(.caption)
                  .foregroundStyle(.secondary)
              }
              .padding(.vertical, 2)
            }
          }
        }
      }
    }
    .navigationTitle("Agent Access")
    .task {
      await loadTokenDetail()
    }
    .refreshable {
      await loadTokenDetail()
    }
    .confirmationDialog(
      "Revoke this token?",
      isPresented: $showRevokeConfirmation,
      titleVisibility: .visible
    ) {
      Button("Revoke token", role: .destructive) {
        Task {
          await revokeToken()
        }
      }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text("This will immediately prevent this token from making new requests.")
    }
  }

  @MainActor
  private func loadTokenDetail() async {
    isLoading = true
    errorMessage = nil
    defer { isLoading = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      detail = try await client.request("tokens/\(tokenId)")
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func revokeToken() async {
    isRevoking = true
    errorMessage = nil
    defer { isRevoking = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let _: EmptyResponse = try await client.request("tokens/\(tokenId)", method: "DELETE")
      await loadTokenDetail()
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
    }
  }

  private func formatDate(_ date: Date) -> String {
    Self.dateFormatter.string(from: date)
  }
}
