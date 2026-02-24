import SwiftUI
import UIKit

struct TokenCreateView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  private static let latestSetupMessageVersion = "v5-pending-terminal-guardrails"

  @State private var label = ""
  @State private var platform: AgentPlatform = .chatgpt
  @State private var expiresAt = ""

  @State private var apis: [ApiWithEndpointsDTO] = []
  @State private var selected: [String: PermissionSelection] = [:]

  @State private var createdToken: String?
  @State private var chatgptSetupMessage: String?
  @State private var setupMessageVersion: String?
  @State private var isLoading = false
  @State private var isSubmitting = false
  @State private var errorMessage: String?
  @State private var copiedMessage: String?

  var body: some View {
    List {
      Section("Token details") {
        TextField("Label (e.g. Claude work assistant)", text: $label)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()

        Picker("Platform", selection: $platform) {
          ForEach(AgentPlatform.allCases) { platform in
            Text(platform.displayName).tag(platform)
          }
        }

        TextField("Expiry ISO datetime (optional)", text: $expiresAt)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()
      }

      Section("Recommended settings") {
        Button("Default") {
          applyDefaultPreset()
        }

        Button("Recommended") {
          applyRecommendedPreset()
        }

        Text("Default: enables all endpoints with MANUAL. Recommended: enables all endpoints, AUTO for reads/GETs and MANUAL for writes/destructive actions.")
          .font(.footnote)
          .foregroundStyle(.secondary)
      }

      Section("Endpoint permissions") {
        if isLoading && apis.isEmpty {
          ProgressView("Loading endpoints...")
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
            await createToken()
          }
        } label: {
          HStack {
            if isSubmitting {
              ProgressView()
            }
            Text("Create token")
          }
        }
        .disabled(isSubmitting)
      }

      if let createdToken {
        Section("Created token") {
          Text(createdToken)
            .font(.footnote.monospaced())
            .textSelection(.enabled)

          Button("Copy token") {
            UIPasteboard.general.string = createdToken
            copiedMessage = "Token copied. Paste it into assistant action/tool auth only."
          }

          Text("Paste token only into assistant action/tool auth, not into instructions.")
            .font(.footnote)
            .foregroundStyle(.secondary)
        }
      }

      if let chatgptSetupMessage {
        Section("Agent setup message") {
          Text(chatgptSetupMessage)
            .font(.footnote)
            .textSelection(.enabled)

          Button("Copy setup message") {
            UIPasteboard.general.string = chatgptSetupMessage
            copiedMessage = "Setup message copied."
          }

          Text("Paste this message into assistant instructions. Keep the token in action/tool auth.")
            .font(.footnote)
            .foregroundStyle(.secondary)

          Text("Setup message version: \(setupMessageVersion ?? "unknown")")
            .font(.footnote)
            .foregroundStyle(.secondary)

          if setupMessageVersion != Self.latestSetupMessageVersion {
            Text("This setup message may be outdated. Create a new token to get the latest instructions.")
              .font(.footnote)
              .foregroundStyle(.orange)
          }
        }
      }

      if let copiedMessage {
        Section {
          Text(copiedMessage)
            .font(.footnote)
            .foregroundStyle(.secondary)
        }
      }

      if let errorMessage {
        Section {
          Text(errorMessage)
            .foregroundStyle(.red)
        }
      }
    }
    .navigationTitle("Create Token")
    .task {
      await loadEndpoints()
    }
    .refreshable {
      await loadEndpoints()
    }
  }

  private func allowedModes(for endpoint: PermissionEndpointDTO) -> [AgentApprovalMode] {
    if endpoint.validApprovalModes.isEmpty {
      return AgentApprovalMode.allCases
    }
    return endpoint.validApprovalModes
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

  private func preferredMode(for endpoint: PermissionEndpointDTO, recommended: Bool) -> AgentApprovalMode {
    if !recommended {
      return allowedModes(for: endpoint).contains(.manual) ? .manual : defaultMode(for: endpoint)
    }

    let method = endpoint.method.uppercased()
    let danger = endpoint.dangerLevel.uppercased()
    let isReadLike = method == "GET" || danger == "READ"
    let candidate: AgentApprovalMode = isReadLike ? .auto : .manual
    return allowedModes(for: endpoint).contains(candidate) ? candidate : defaultMode(for: endpoint)
  }

  @MainActor
  private func normalizeSelectionsForAllowedModes() {
    var next = selected
    for api in apis {
      for endpoint in api.endpoints {
        guard var current = next[endpoint.id] else {
          continue
        }
        if !allowedModes(for: endpoint).contains(current.approvalMode) {
          current.approvalMode = defaultMode(for: endpoint)
          next[endpoint.id] = current
        }
      }
    }
    selected = next
  }

  @MainActor
  private func loadEndpoints() async {
    isLoading = true
    errorMessage = nil
    defer { isLoading = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      apis = try await client.request("permissions/endpoints")
      normalizeSelectionsForAllowedModes()
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func createToken() async {
    errorMessage = nil

    let trimmedLabel = label.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmedLabel.isEmpty else {
      errorMessage = "Label is required"
      return
    }

    let permissions = selected.compactMap { endpointId, selection in
      selection.enabled ? TokenPermissionPayload(endpointId: endpointId, approvalMode: selection.approvalMode) : nil
    }

    guard !permissions.isEmpty else {
      errorMessage = "Select at least one endpoint"
      return
    }

    isSubmitting = true
    defer { isSubmitting = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let response: TokenCreateResponseDTO = try await client.request(
        "tokens",
        method: "POST",
        body: TokenCreatePayload(
          label: trimmedLabel,
          platform: platform,
          expiresAt: expiresAt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : expiresAt.trimmingCharacters(in: .whitespacesAndNewlines),
          permissions: permissions
        )
      )
      createdToken = response.token
      chatgptSetupMessage = response.chatgptSetupMessage
      setupMessageVersion = response.setupMessageVersion
      copiedMessage = nil
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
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

  private func applyDefaultPreset() {
    var next: [String: PermissionSelection] = [:]
    for api in apis {
      for endpoint in api.endpoints {
        next[endpoint.id] = PermissionSelection(
          enabled: true,
          approvalMode: preferredMode(for: endpoint, recommended: false)
        )
      }
    }
    selected = next
  }

  private func applyRecommendedPreset() {
    var next: [String: PermissionSelection] = [:]
    for api in apis {
      for endpoint in api.endpoints {
        next[endpoint.id] = PermissionSelection(
          enabled: true,
          approvalMode: preferredMode(for: endpoint, recommended: true)
        )
      }
    }
    selected = next
  }
}

private struct PermissionSelection {
  var enabled: Bool
  var approvalMode: AgentApprovalMode
}

private enum AgentPlatform: String, Codable, CaseIterable, Identifiable {
  case claude = "CLAUDE"
  case chatgpt = "CHATGPT"
  case other = "OTHER"

  var id: String { rawValue }

  var displayName: String {
    switch self {
    case .claude:
      return "Claude"
    case .chatgpt:
      return "ChatGPT"
    case .other:
      return "Other"
    }
  }
}

private struct TokenCreatePayload: Encodable {
  let label: String
  let platform: AgentPlatform
  let expiresAt: String?
  let permissions: [TokenPermissionPayload]
}

private struct TokenPermissionPayload: Encodable {
  let endpointId: String
  let approvalMode: AgentApprovalMode
}
