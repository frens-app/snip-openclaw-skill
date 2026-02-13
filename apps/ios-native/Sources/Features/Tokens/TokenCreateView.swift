import SwiftUI
import UIKit

struct TokenCreateView: View {
  @EnvironmentObject private var sessionStore: SessionStore

  @State private var label = ""
  @State private var platform = "chatgpt"
  @State private var expiresAt = ""

  @State private var apis: [ApiWithEndpointsDTO] = []
  @State private var selected: [String: PermissionSelection] = [:]

  @State private var createdToken: String?
  @State private var isLoading = false
  @State private var isSubmitting = false
  @State private var errorMessage: String?

  var body: some View {
    List {
      Section("Token details") {
        TextField("Label (e.g. Claude work assistant)", text: $label)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()

        TextField("Platform (chatgpt / claude / custom)", text: $platform)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()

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

        Text("Default: enables all endpoints with NOTIFY. Recommended: enables all endpoints, AUTO for reads/GETs and NOTIFY for writes/destructive actions.")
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
                Toggle(isOn: binding(for: endpoint.id).enabled) {
                  VStack(alignment: .leading, spacing: 4) {
                    Text("\(endpoint.method) \(endpoint.slug)")
                      .font(.subheadline.weight(.semibold))
                    Text(endpoint.pathPattern)
                      .font(.caption)
                      .foregroundStyle(.secondary)
                    Text("Danger: \(endpoint.dangerLevel)")
                      .font(.caption2)
                      .foregroundStyle(.secondary)
                  }
                }

                if selected[endpoint.id]?.enabled == true {
                  Picker("Approval mode", selection: binding(for: endpoint.id).approvalMode) {
                    ForEach(AgentApprovalMode.allCases, id: \.self) { mode in
                      Text(mode.rawValue).tag(mode)
                    }
                  }
                  .pickerStyle(.segmented)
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
          }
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

  @MainActor
  private func loadEndpoints() async {
    isLoading = true
    errorMessage = nil
    defer { isLoading = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      apis = try await client.request("permissions/endpoints")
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
          platform: platform.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : platform.trimmingCharacters(in: .whitespacesAndNewlines),
          expiresAt: expiresAt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : expiresAt.trimmingCharacters(in: .whitespacesAndNewlines),
          permissions: permissions
        )
      )
      createdToken = response.token
    } catch {
      errorMessage = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  private func binding(for endpointId: String) -> Binding<PermissionSelection> {
    Binding(
      get: {
        selected[endpointId] ?? PermissionSelection(enabled: false, approvalMode: .auto)
      },
      set: { value in
        selected[endpointId] = value
      }
    )
  }

  private func applyDefaultPreset() {
    var next: [String: PermissionSelection] = [:]
    for api in apis {
      for endpoint in api.endpoints {
        next[endpoint.id] = PermissionSelection(enabled: true, approvalMode: .notify)
      }
    }
    selected = next
  }

  private func applyRecommendedPreset() {
    var next: [String: PermissionSelection] = [:]
    for api in apis {
      for endpoint in api.endpoints {
        let method = endpoint.method.uppercased()
        let danger = endpoint.dangerLevel.uppercased()
        let isReadLike = method == "GET" || danger == "READ"
        next[endpoint.id] = PermissionSelection(
          enabled: true,
          approvalMode: isReadLike ? .auto : .notify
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

private struct TokenCreatePayload: Encodable {
  let label: String
  let platform: String?
  let expiresAt: String?
  let permissions: [TokenPermissionPayload]
}

private struct TokenPermissionPayload: Encodable {
  let endpointId: String
  let approvalMode: AgentApprovalMode
}
