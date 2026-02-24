import SwiftUI
import UIKit

struct TokenSettingsView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  private static let latestSetupMessageVersion = "v5-pending-terminal-guardrails"

  let tokenId: String

  @State private var detail: AgentTokenDetailDTO?
  @State private var isLoading = false
  @State private var isRevoking = false
  @State private var isSavingPermissions = false
  @State private var errorMessage: String?
  @State private var copiedMessage: String?
  @State private var showRevokeConfirmation = false
  @State private var apis: [ApiWithEndpointsDTO] = []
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
            copiedMessage = "Token copied. Paste it into assistant action/tool auth only."
          }

          if let chatgptSetupMessage = detail.chatgptSetupMessage {
            Button("Copy setup message") {
              UIPasteboard.general.string = chatgptSetupMessage
              copiedMessage = "Setup message copied."
            }
          }

          Button("Revoke token", role: .destructive) {
            showRevokeConfirmation = true
          }
          .disabled(detail.isRevoked || isRevoking)

          Text("Paste token only into assistant action/tool auth, not into instructions.")
            .font(.footnote)
            .foregroundStyle(.secondary)

          if detail.setupMessageVersion != Self.latestSetupMessageVersion {
            Text("Setup message for this token may be outdated. Create a new token and copy its setup message.")
              .font(.footnote)
              .foregroundStyle(.orange)
          }

          if let copiedMessage {
            Text(copiedMessage)
              .font(.footnote)
              .foregroundStyle(.secondary)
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

              ForEach(api.endpoints) { endpoint in
                VStack(alignment: .leading, spacing: 8) {
                  Toggle(isOn: binding(for: endpoint.id, endpoint: endpoint).enabled) {
                    VStack(alignment: .leading, spacing: 4) {
                      Text("\(endpoint.method) \(endpoint.slug)")
                        .font(.subheadline.weight(.semibold))
                      Text(endpoint.pathPattern)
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
      await loadAll()
    }
    .refreshable {
      await loadAll()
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
    errorMessage = nil

    do {
      let client = APIClient(tokenProvider: sessionStore)
      detail = try await client.request("tokens/\(tokenId)")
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
      apis = try await client.request("permissions/endpoints")
      syncSelections()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func loadAll() async {
    isLoading = true
    defer { isLoading = false }
    await loadTokenDetail()
    await loadEndpoints()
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

  @MainActor
  private func savePermissions() async {
    guard !apis.isEmpty else {
      errorMessage = "Permission catalog unavailable."
      return
    }

    isSavingPermissions = true
    errorMessage = nil
    defer { isSavingPermissions = false }

    let payloadPermissions = selected.compactMap { endpointId, selection in
      selection.enabled ? TokenPermissionsUpdatePayload.Permission(endpointId: endpointId, approvalMode: selection.approvalMode) : nil
    }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let _: EmptyResponse = try await client.request(
        "tokens/\(tokenId)/permissions",
        method: "PUT",
        body: TokenPermissionsUpdatePayload(permissions: payloadPermissions)
      )
      copiedMessage = "Permissions saved."
      await loadTokenDetail()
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

    var byEndpointId: [String: AgentApprovalMode] = [:]
    for permission in detail.permissions {
      guard let endpointId = permission.endpointId else {
        continue
      }
      byEndpointId[endpointId] = mode(from: permission.approvalMode)
    }

    var next: [String: PermissionSelection] = [:]
    for api in apis {
      for endpoint in api.endpoints {
        let selectedMode = byEndpointId[endpoint.id] ?? defaultMode(for: endpoint)
        let modeToUse = allowedModes(for: endpoint).contains(selectedMode) ? selectedMode : defaultMode(for: endpoint)
        next[endpoint.id] = PermissionSelection(enabled: byEndpointId[endpoint.id] != nil, approvalMode: modeToUse)
      }
    }

    selected = next
  }

  private func binding(for endpointId: String, endpoint: PermissionEndpointDTO) -> Binding<PermissionSelection> {
    Binding(
      get: {
        selected[endpointId] ?? PermissionSelection(enabled: false, approvalMode: defaultMode(for: endpoint))
      },
      set: { value in
        var next = value
        if !allowedModes(for: endpoint).contains(next.approvalMode) {
          next.approvalMode = defaultMode(for: endpoint)
        }
        selected[endpointId] = next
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
