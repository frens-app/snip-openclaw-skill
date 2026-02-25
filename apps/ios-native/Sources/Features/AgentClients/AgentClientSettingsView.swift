import SwiftUI
import UIKit

struct AgentClientSettingsView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  private static let latestSetupMessageVersion = "v5-pending-terminal-guardrails"

  let clientId: String

  @State private var detail: AgentClientDetailDTO?
  @State private var isLoading = false
  @State private var isRevoking = false
  @State private var isRegenerating = false
  @State private var isSavingPermissions = false
  @State private var errorMessage: String?
  @State private var copiedMessage: String?
  @State private var regeneratedToken: String?
  @State private var showRevokeConfirmation = false
  @State private var apis: [ApiWithOperationsDTO] = []
  @State private var selected: [String: PermissionSelection] = [:]

  private static let dateFormatter: DateFormatter = {
    let formatter = DateFormatter()
    formatter.dateStyle = .medium
    formatter.timeStyle = .short
    return formatter
  }()

  var body: some View {
    List {
      if isLoading && detail == nil {
        ProgressView("Loading agent client settings...")
      } else if let errorMessage {
        Text(errorMessage)
          .foregroundStyle(.red)
      } else if let detail {
        Section("Agent Client") {
          row("Label", detail.label)
          row("Platform", detail.platform ?? "Unknown")
          row("Max req / hour", detail.maxRequestsPerHour.map(String.init) ?? "120")
          row("Connected", formatDate(detail.createdAt))
          row("Credential", detail.activeBearerTokenPrefix ?? "Unavailable")
          row("Expires", detail.expiresAt.map(formatDate) ?? "Never")
          row("Status", detail.isRevoked ? "Revoked" : "Active")
        }

        Section("Actions") {
          Button("Regenerate token") {
            Task {
              await regenerateToken()
            }
          }
          .disabled(detail.isRevoked || isRegenerating)

          if let chatgptSetupMessage = detail.chatgptSetupMessage {
            Button("Copy setup message") {
              UIPasteboard.general.string = chatgptSetupMessage
              copiedMessage = "Setup message copied."
            }
          }

          Button("Revoke agent client", role: .destructive) {
            showRevokeConfirmation = true
          }
          .disabled(detail.isRevoked || isRevoking)

          Text("Bearer tokens are only shown once at creation or regeneration.")
            .font(.footnote)
            .foregroundStyle(.secondary)

          if detail.setupMessageVersion != Self.latestSetupMessageVersion {
            Text("Setup message for this agent client may be outdated. Regenerate and copy the latest setup message.")
              .font(.footnote)
              .foregroundStyle(.orange)
          }

          if let copiedMessage {
            Text(copiedMessage)
              .font(.footnote)
              .foregroundStyle(.secondary)
          }
        }

        if let regeneratedToken {
          Section("Regenerated token") {
            Text(regeneratedToken)
              .font(.footnote.monospaced())
              .textSelection(.enabled)

            Button("Copy token") {
              UIPasteboard.general.string = regeneratedToken
              copiedMessage = "Token copied. Paste it into assistant action/tool auth only."
            }
          }
        }

        if let chatgptSetupMessage = detail.chatgptSetupMessage {
          Section("Agent setup message") {
            Text(chatgptSetupMessage)
              .font(.footnote)
              .textSelection(.enabled)

            Text("Setup message version: \(detail.setupMessageVersion ?? "unknown")")
              .font(.footnote)
              .foregroundStyle(.secondary)
          }
        }

        Section("Permissions") {
          if isLoading && apis.isEmpty {
            ProgressView("Loading permissions...")
          } else {
            ForEach(apis) { api in
              Text(api.name)
                .font(.headline)
                .padding(.top, 6)

              ForEach(api.operations) { endpoint in
                VStack(alignment: .leading, spacing: 8) {
                  Toggle(isOn: binding(for: endpoint.id, endpoint: endpoint).enabled) {
                    VStack(alignment: .leading, spacing: 4) {
                      Text("\(endpoint.method) \(endpoint.displayName ?? endpoint.operationSlug)")
                        .font(.subheadline.weight(.semibold))
                      Text(endpoint.pathPattern ?? "Local operation")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                      Text("Danger: \(endpoint.dangerLevel)")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                      Text("Allowed modes: \(allowedModeLabel(for: endpoint))")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    }
                  }

                  if selected[endpoint.id]?.enabled == true {
                    if allowedModes(for: endpoint).count > 1 {
                      Picker("Approval mode", selection: binding(for: endpoint.id, endpoint: endpoint).approvalMode) {
                        ForEach(allowedModes(for: endpoint), id: \.self) { mode in
                          Text(mode.rawValue).tag(mode)
                        }
                      }
                      .pickerStyle(.segmented)
                    } else {
                      Text("Mode: \(defaultMode(for: endpoint).rawValue)")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    }

                    if api.slug == "apple-reminders" {
                      Text("Runs on your device. AUTO is best effort; open the app if iOS delays background execution.")
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                    }
                  }
                }
                .padding(.vertical, 4)
              }
            }
          }
        }

        Section {
          Button {
            Task {
              await savePermissions()
            }
          } label: {
            HStack {
              if isSavingPermissions {
                ProgressView()
              }
              Text("Save permission changes")
            }
          }
          .disabled(isSavingPermissions || detail.isRevoked)
        }

        Section("Recent usage") {
          if detail.recentRequests.isEmpty {
            Text("No recent usage")
              .foregroundStyle(.secondary)
          } else {
            ForEach(detail.recentRequests) { request in
              VStack(alignment: .leading, spacing: 4) {
                Text("\(request.method) \(request.requestUrl ?? request.id)")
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
      await loadAll()
    }
    .refreshable {
      await loadAll()
    }
    .confirmationDialog(
      "Revoke this agent client?",
      isPresented: $showRevokeConfirmation,
      titleVisibility: .visible
    ) {
      Button("Revoke agent client", role: .destructive) {
        Task {
          await revokeAgentClient()
        }
      }
      Button("Cancel", role: .cancel) {}
    } message: {
      Text("This will immediately prevent this agent client from making new requests.")
    }
  }

  @MainActor
  private func loadAgentClientDetail() async {
    errorMessage = nil

    do {
      let client = APIClient(tokenProvider: sessionStore)
      detail = try await client.request("agents/\(clientId)")
      syncSelections()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func loadEndpoints() async {
    errorMessage = nil

    do {
      let client = APIClient(tokenProvider: sessionStore)
      apis = try await client.request("permissions/operations")
      syncSelections()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func loadAll() async {
    isLoading = true
    defer { isLoading = false }
    await loadAgentClientDetail()
    await loadEndpoints()
  }

  @MainActor
  private func revokeAgentClient() async {
    isRevoking = true
    errorMessage = nil
    defer { isRevoking = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let _: EmptyResponse = try await client.request("agents/\(clientId)/revoke", method: "POST")
      await loadAgentClientDetail()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func regenerateToken() async {
    isRegenerating = true
    errorMessage = nil
    defer { isRegenerating = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let response: AgentCredentialRegenerateResponseDTO = try await client.request(
        "agents/\(clientId)/regenerate",
        method: "POST"
      )
      regeneratedToken = response.token
      copiedMessage = "New token generated. Copy it now; it will not be shown again."
      await loadAgentClientDetail()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func savePermissions() async {
    guard !apis.isEmpty else {
      errorMessage = "Permission catalog unavailable."
      return
    }

    isSavingPermissions = true
    errorMessage = nil
    defer { isSavingPermissions = false }

    let payloadPermissions = selected.compactMap { operationKey, selection in
      selection.enabled
        ? TokenPermissionsUpdatePayload.Permission(operationKey: operationKey, approvalMode: selection.approvalMode)
        : nil
    }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let _: EmptyResponse = try await client.request(
        "agents/\(clientId)/permissions",
        method: "PUT",
        body: TokenPermissionsUpdatePayload(permissions: payloadPermissions)
      )
      copiedMessage = "Permissions saved."
      await loadAgentClientDetail()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  private func mode(from value: String) -> AgentApprovalMode {
    AgentApprovalMode(rawValue: value) ?? .manual
  }

  private func allowedModes(for endpoint: PermissionEndpointDTO) -> [AgentApprovalMode] {
    endpoint.validApprovalModes.isEmpty ? AgentApprovalMode.allCases : endpoint.validApprovalModes
  }

  private func defaultMode(for endpoint: PermissionEndpointDTO) -> AgentApprovalMode {
    let modes = allowedModes(for: endpoint)
    if let endpointDefault = endpoint.defaultApprovalMode, modes.contains(endpointDefault) {
      return endpointDefault
    }
    if modes.contains(.auto) {
      return .auto
    }
    return modes.first ?? .manual
  }

  private func allowedModeLabel(for endpoint: PermissionEndpointDTO) -> String {
    allowedModes(for: endpoint).map(\.rawValue).joined(separator: ", ")
  }

  @MainActor
  private func syncSelections() {
    guard let detail else {
      return
    }

    var byOperationKey: [String: AgentApprovalMode] = [:]
    for permission in detail.permissions {
      byOperationKey[permission.operationKey] = mode(from: permission.approvalMode)
    }

    var next: [String: PermissionSelection] = [:]
    for api in apis {
      for endpoint in api.operations {
        let selectedMode = byOperationKey[endpoint.id] ?? defaultMode(for: endpoint)
        let modeToUse = allowedModes(for: endpoint).contains(selectedMode) ? selectedMode : defaultMode(for: endpoint)
        next[endpoint.id] = PermissionSelection(enabled: byOperationKey[endpoint.id] != nil, approvalMode: modeToUse)
      }
    }

    selected = next
  }

  private func binding(for operationKey: String, endpoint: PermissionEndpointDTO) -> Binding<PermissionSelection> {
    Binding(
      get: {
        selected[operationKey] ?? PermissionSelection(enabled: false, approvalMode: defaultMode(for: endpoint))
      },
      set: { value in
        var next = value
        if !allowedModes(for: endpoint).contains(next.approvalMode) {
          next.approvalMode = defaultMode(for: endpoint)
        }
        selected[operationKey] = next
      }
    )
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

private struct PermissionSelection {
  var enabled: Bool
  var approvalMode: AgentApprovalMode
}
