import SwiftUI
@preconcurrency import EventKit
import UIKit

struct HomeView: View {
  @EnvironmentObject private var sessionStore: SessionStore
  @State private var pendingApprovals: [ApprovalRequestDTO] = []
  @State private var isLoadingApprovals = false
  @State private var approvalsError: String?
  @State private var selectedApproval: ApprovalRequestDTO?
  @State private var isSubmittingApprovalDecision = false
  @State private var approvalDecisionError: String?
  @State private var isRequestBodyExpanded = false
  @State private var agentPermissions: [AgentPermissionCardModel] = []
  @State private var isLoadingAgentPermissions = false
  @State private var agentPermissionsError: String?
  @State private var showAgentClientCreate = false
  @State private var showAllAgentClients = false
  @State private var selectedAgentClientId: SelectedAgentClientRoute?
  @State private var selectedConnectionId: SelectedConnectionRoute?
  @State private var tools: [ConnectedToolCardModel] = []
  @State private var isLoadingTools = false
  @State private var toolsError: String?
  @State private var connectingToolSlugs: Set<String> = []
  #if INTERNAL_DEV_MENU
  @StateObject private var devMenuStore = DevMenuStore()
  #endif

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

      Section("Connected Tools") {
        connectedToolsSection
          .listRowBackground(Color.clear)
          .listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 0, trailing: 0))
          .listRowSeparator(.hidden)
      }

      Section("Workspace") {
        NavigationLink(value: AppRoute.connections) {
          Label("Connections", systemImage: "link")
        }
        NavigationLink(value: AppRoute.agentClients) {
          Label("Agent Clients", systemImage: "key")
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
        HStack(spacing: 10) {
          #if INTERNAL_DEV_MENU
          if isDevMenuVisible {
            Button {
              devMenuStore.setExecutor(makeDevMenuRunner())
              devMenuStore.present()
            } label: {
              Image(systemName: "hammer")
                .font(.headline.weight(.semibold))
                .frame(width: 34, height: 34)
                .background(Color(.secondarySystemBackground))
                .clipShape(Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Developer menu")
          }
          #endif

          NavigationLink(value: AppRoute.profile) {
            ProfileAvatar(label: profileInitial)
          }
          .buttonStyle(.plain)
          .offset(y: -1)
        }
      }
    }
    .task {
      await loadHomeData()
      if let pendingRoute = sessionStore.pendingPushRoute {
        await openApprovalFromPush(route: pendingRoute)
      }
    }
    .refreshable {
      await loadHomeData()
    }
    .sheet(item: $selectedApproval) { approval in
      approvalSheet(for: approval)
    }
    #if INTERNAL_DEV_MENU
    .sheet(isPresented: $devMenuStore.isPresented) {
      DevMenuView(store: devMenuStore)
    }
    #endif
    .onChange(of: sessionStore.pendingPushRoute?.requestId) { _, _ in
      guard let pendingRoute = sessionStore.pendingPushRoute else {
        return
      }
      Task { @MainActor in
        await openApprovalFromPush(route: pendingRoute)
      }
    }
    .onReceive(NotificationCenter.default.publisher(for: .didReceiveForegroundPushNotification)) { notification in
      guard let route = notification.object as? PushNotificationRoute else {
        return
      }

      Task { @MainActor in
        await loadPendingApprovals()

        // Foreground approval pushes should open immediately when this is the only pending request.
        guard selectedApproval == nil, pendingApprovals.count == 1 else {
          return
        }

        await openApprovalFromPush(route: route)
      }
    }
    .onChange(of: selectedApproval?.id) { _, _ in
      isRequestBodyExpanded = false
    }
    .navigationDestination(isPresented: $showAgentClientCreate) {
      AgentClientCreateView()
    }
    .navigationDestination(isPresented: $showAllAgentClients) {
      AgentClientsView()
    }
    .navigationDestination(item: $selectedAgentClientId) { route in
      AgentClientSettingsView(clientId: route.id)
    }
    .navigationDestination(item: $selectedConnectionId) { route in
      ConnectionSettingsView(connectionId: route.id)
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
          isRequestBodyExpanded = false
          selectedApproval = approval
        } label: {
          HStack(spacing: 12) {
            Image(systemName: "checkmark.shield")
              .foregroundStyle(.orange)
            VStack(alignment: .leading, spacing: 4) {
              Text(approval.requestingApiHost ?? approval.requesterLabel ?? "Unknown requester")
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.primary)
                .lineLimit(1)
              Text(approval.permissionSummary)
                .font(.caption)
                .foregroundStyle(.secondary)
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
    VStack(alignment: .center, spacing: 12) {
      Capsule()
        .fill(Color.secondary.opacity(0.25))
        .frame(width: 36, height: 5)
        .frame(maxWidth: .infinity)
        .padding(.top, 8)

      ZStack {
        Circle()
          .fill(Color(red: 0.87, green: 0.94, blue: 1.0))
          .frame(width: 64, height: 64)
        Image(systemName: "network")
          .font(.system(size: 28, weight: .semibold))
          .foregroundStyle(Color(red: 0.10, green: 0.41, blue: 0.95))
      }
      .padding(.top, 4)

      Text(approval.requestingApiHost ?? approval.requesterLabel ?? "Unknown API")
        .font(.title3.weight(.bold))
        .lineLimit(1)

      Text("wants permission to")
        .font(.title3.weight(.medium))
        .foregroundStyle(.secondary)
        .padding(.top, -4)

      ScrollView {
        VStack(alignment: .leading, spacing: 12) {
          VStack(alignment: .leading, spacing: 6) {
            Text("Permission requested")
              .font(.caption.weight(.semibold))
              .foregroundStyle(.secondary)
            Text(approval.permissionSummary)
              .font(.subheadline.weight(.bold))
              .foregroundStyle(.primary)
              .lineLimit(3)
          }
          .frame(maxWidth: .infinity, alignment: .leading)

          Text("Requested \(approval.createdAt, style: .relative)")
            .font(.caption)
            .foregroundStyle(.secondary)

          if approval.status != "PENDING" {
            Text("Status: \(approvalStatusLabel(approval.status))")
              .font(.subheadline.weight(.semibold))
              .foregroundStyle(.secondary)
          }

          RequestPreview(approval: approval)

          if let requestBody = approval.requestBodyPretty {
            Button {
              withAnimation(.easeInOut(duration: 0.2)) {
                isRequestBodyExpanded.toggle()
              }
            } label: {
              HStack(spacing: 8) {
                Image(systemName: isRequestBodyExpanded ? "chevron.down" : "chevron.right")
                  .font(.caption.weight(.semibold))
                  .foregroundStyle(.secondary)
                Text(isRequestBodyExpanded ? "Hide request details" : "Show request details")
                  .font(.subheadline.weight(.semibold))
                  .foregroundStyle(.primary)
                Spacer()
              }
            }
            .buttonStyle(.plain)

            if isRequestBodyExpanded {
              ScrollView {
                Text(requestBody)
                  .font(.system(.footnote, design: .monospaced))
                  .foregroundStyle(.primary)
                  .textSelection(.enabled)
                  .frame(maxWidth: .infinity, alignment: .leading)
              }
              .frame(maxHeight: 170)
              .padding(12)
              .background(Color(.secondarySystemBackground))
              .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
          }
        }
        .padding(16)
        .background(Color(.systemGray6).opacity(0.7))
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
    }
    .safeAreaInset(edge: .bottom) {
      approvalSheetActions(for: approval)
        .padding(.horizontal, 20)
        .padding(.top, 8)
        .padding(.bottom, 12)
        .background(.ultraThinMaterial)
    }
    .padding(.horizontal, 20)
    .presentationDetents([.medium, .large])
    .presentationDragIndicator(.hidden)
  }

  @ViewBuilder
  private func approvalSheetActions(for approval: ApprovalRequestDTO) -> some View {
    VStack(spacing: 10) {
      if let approvalDecisionError {
        Text(approvalDecisionError)
          .font(.footnote.weight(.semibold))
          .foregroundStyle(.red)
          .frame(maxWidth: .infinity, alignment: .leading)
      }

      if approval.status != "PENDING" {
        Button {
          selectedApproval = nil
        } label: {
          Text("Close")
            .font(.headline.weight(.bold))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 15)
        }
        .foregroundStyle(.white)
        .background(Color(red: 0.10, green: 0.41, blue: 0.95))
        .clipShape(Capsule())
      } else if !approval.canApproveOnThisDevice {
        Text(approval.approvalUnavailableReason ?? "This request cannot be approved on this device.")
          .font(.footnote.weight(.semibold))
          .foregroundStyle(.secondary)
          .frame(maxWidth: .infinity, alignment: .leading)

        Button {
          selectedApproval = nil
        } label: {
          Text("Close")
            .font(.headline.weight(.bold))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 15)
        }
        .foregroundStyle(.white)
        .background(Color(red: 0.10, green: 0.41, blue: 0.95))
        .clipShape(Capsule())
      } else {
        HStack(spacing: 12) {
          Button {
            Task {
              await respond(to: approval, decision: .denied)
            }
          } label: {
            Text("Decline")
              .font(.headline.weight(.bold))
              .frame(maxWidth: .infinity)
              .padding(.vertical, 15)
          }
          .foregroundStyle(Color(red: 0.40, green: 0.44, blue: 0.52))
          .background(Color(.systemGray5))
          .clipShape(Capsule())
          .disabled(isSubmittingApprovalDecision)

          Button {
            Task {
              await respond(to: approval, decision: .approved)
            }
          } label: {
            if isSubmittingApprovalDecision {
              ProgressView()
                .frame(maxWidth: .infinity)
                .padding(.vertical, 15)
            } else {
              Text("Approve")
                .font(.headline.weight(.bold))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 15)
            }
          }
          .foregroundStyle(.white)
          .background(Color(red: 0.10, green: 0.41, blue: 0.95))
          .clipShape(Capsule())
          .disabled(isSubmittingApprovalDecision)
        }
      }
    }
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
          showAllAgentClients = true
        } label: {
          Text("See all")
            .font(.subheadline.weight(.semibold))
        }
        .buttonStyle(.plain)
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 8)
  }

  @ViewBuilder
  private var connectedToolsSection: some View {
    let collectionItems = tools.map {
      $0.connectionState == .connectedHere ? ConnectedToolsItem.connected($0) : ConnectedToolsItem.available($0)
    }
    let cardWidth = max(140, (UIScreen.main.bounds.width - 56) * 0.5)
    let rowCount = Int(ceil(Double(max(collectionItems.count, 1)) / 2.0))
    let collectionHeight = CGFloat(rowCount) * cardWidth + CGFloat(max(0, rowCount - 1)) * 12

    VStack(alignment: .leading, spacing: 12) {
      if isLoadingTools && tools.isEmpty {
        ProgressView("Loading tools...")
          .padding(.horizontal, 2)
      } else if let toolsError {
        Text(toolsError)
          .font(.footnote)
          .foregroundStyle(.red)
          .padding(.horizontal, 2)
      } else if collectionItems.isEmpty {
        Text("No tools available.")
          .font(.subheadline)
          .foregroundStyle(.secondary)
          .padding(.horizontal, 2)
      } else {
        ConnectedToolsCollectionView(items: collectionItems, connectingSlugs: connectingToolSlugs) { selection in
          handleToolSelection(selection)
        }
        .frame(height: collectionHeight)
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 8)
  }

  @MainActor
  private func loadHomeData() async {
    await loadPendingApprovals()
    await loadAgentPermissions()
    await loadConnectedTools()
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
      let tokens: [AgentClientDTO] = try await client.request("agents")

      agentPermissions = tokens
        .filter { !$0.isRevoked }
        .map { token in
          AgentPermissionCardModel(
            id: token.id,
            agentName: token.label,
            platform: token.platform,
            connectedAt: token.createdAt,
            lastUsedAt: token.lastUsedAt
          )
        }
    } catch {
      agentPermissionsError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func loadConnectedTools() async {
    isLoadingTools = true
    toolsError = nil
    defer { isLoadingTools = false }

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let apis: [ApiDTO] = try await client.request("permissions/operations")
      let connections: [ConnectionDTO] = try await client.request("connections")

      let activeConnections = Dictionary(
        uniqueKeysWithValues: connections
          .filter { $0.isActive && $0.revokedAt == nil }
          .map { ($0.apiSlug, $0) }
      )

      let connectableTools = apis
        .map { api in
          let connection = activeConnections[api.id]
          let connectionState = connectionState(for: connection)
          return ConnectedToolCardModel(
            id: api.id,
            connectionId: connection?.id,
            apiSlug: api.slug,
            name: api.name,
            iconUrl: api.iconUrl,
            connectedAt: connection?.createdAt,
            connectionState: connectionState,
            connectAction: connectAction(for: api.slug, connectionState: connectionState)
          )
        }
        .sorted { lhs, rhs in
          if lhs.connectionState.sortPriority != rhs.connectionState.sortPriority {
            return lhs.connectionState.sortPriority < rhs.connectionState.sortPriority
          }
          return lhs.name.localizedCaseInsensitiveCompare(rhs.name) == .orderedAscending
        }

      tools = connectableTools
    } catch {
      toolsError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  @MainActor
  private func respond(to approval: ApprovalRequestDTO, decision: ApprovalDecision) async {
    AppLogger.approvals.info(
      "Respond start approvalId=\(approval.id, privacy: .public) decision=\(decision.rawValue, privacy: .public) method=\(approval.method, privacy: .public) endpoint=\(approval.endpoint, privacy: .public)"
    )
    isSubmittingApprovalDecision = true
    approvalDecisionError = nil
    defer { isSubmittingApprovalDecision = false }

    if decision == .approved && !approval.canApproveOnThisDevice {
      approvalDecisionError = approval.approvalUnavailableReason ?? "This request cannot be approved on this device."
      return
    }

    struct ApprovalDecisionPayload: Encodable {
      let decision: String
    }

    do {
      let client = APIClient(tokenProvider: sessionStore)

      if decision == .approved, approval.isAppleRemindersIOSRequest {
        AppLogger.approvals.info(
          "Approval \(approval.id, privacy: .public) will execute on iOS reminders path"
        )
        let remindersService = RemindersExecutionService()
        do {
          let executionResult = try await remindersService.execute(approval: approval)
          AppLogger.approvals.info(
            "Approval \(approval.id, privacy: .public) local execution complete result=\(executionResult.result, privacy: .public)"
          )

          struct DeviceResultPayload: Encodable {
            let result: String
            let resultReason: String
            let requestUrl: String?
            let responseBodyJson: String?
          }

          let payload = DeviceResultPayload(
            result: executionResult.result,
            resultReason: executionResult.resultReason,
            requestUrl: executionResult.requestUrl,
            responseBodyJson: executionResult.responseBodyJson
          )

          let _: ApprovalRequestDTO = try await client.request(
            "approvals/\(approval.id)/device-result",
            method: "POST",
            body: payload
          )
          AppLogger.approvals.info(
            "Approval \(approval.id, privacy: .public) device-result posted successfully"
          )
        } catch {
          AppLogger.approvals.error(
            "Approval \(approval.id, privacy: .public) local execution failed error=\((error as NSError).localizedDescription, privacy: .public)"
          )
          let unsupportedOperationReason = "Operation key is not supported by this app version"
          let isUnsupportedOperation = (error as? APIError)?.code == "ios_reminders_unsupported"
          struct DeviceResultPayload: Encodable {
            let result: String
            let resultReason: String
            let requestUrl: String?
            let responseBodyJson: String?
          }

          let failurePayload = DeviceResultPayload(
            result: isUnsupportedOperation ? "UNSUPPORTED_OPERATION" : "UPSTREAM_ERROR",
            resultReason: isUnsupportedOperation
              ? unsupportedOperationReason
              : (error as? LocalizedError)?.errorDescription ?? error.localizedDescription,
            requestUrl: approval.requestUrl,
            responseBodyJson: nil
          )

          let _: ApprovalRequestDTO = try await client.request(
            "approvals/\(approval.id)/device-result",
            method: "POST",
            body: failurePayload
          )
          AppLogger.approvals.info(
            "Approval \(approval.id, privacy: .public) failure device-result posted result=\(failurePayload.result, privacy: .public)"
          )
        }
      } else {
        AppLogger.approvals.info(
          "Approval \(approval.id, privacy: .public) using default respond endpoint"
        )
        let _: ApprovalRequestDTO = try await client.request(
          "approvals/\(approval.id)/respond",
          method: "POST",
          body: ApprovalDecisionPayload(decision: decision.rawValue)
        )
      }
      pendingApprovals.removeAll { $0.id == approval.id }
      selectedApproval = nil
      AppLogger.approvals.info("Respond success approvalId=\(approval.id, privacy: .public)")
    } catch {
      AppLogger.approvals.error(
        "Respond failed approvalId=\(approval.id, privacy: .public) error=\((error as NSError).localizedDescription, privacy: .public)"
      )
      approvalDecisionError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }

  private func handleSelection(_ selection: AgentsAccessSelection) {
    switch selection {
    case .create:
      showAgentClientCreate = true
    case .token(let id):
      selectedAgentClientId = SelectedAgentClientRoute(id: id)
    }
  }

  private func handleToolSelection(_ selection: ConnectedToolsSelection) {
    switch selection {
    case .connect(let apiSlug):
      connectTool(apiSlug)
    case .openSettings(let apiSlug):
      openSettingsForTool(apiSlug)
    case .openConnection(let connectionId):
      selectedConnectionId = SelectedConnectionRoute(id: connectionId)
    }
  }

  private func connectTool(_ apiSlug: String) {
    if let tool = tools.first(where: { $0.apiSlug == apiSlug }), tool.connectAction == .openSettings {
      openSettingsForTool(apiSlug)
      return
    }

    guard !connectingToolSlugs.contains(apiSlug) else {
      return
    }

    Task { @MainActor in
      connectingToolSlugs.insert(apiSlug)
      toolsError = nil
      defer { connectingToolSlugs.remove(apiSlug) }

      do {
        if let tool = tools.first(where: { $0.apiSlug == apiSlug }), tool.apiSlug == "apple-reminders" {
          let remindersPermissionService = RemindersPermissionService()
          try await remindersPermissionService.ensurePermissionGranted()

          struct DevicePermissionPayload: Encodable {
            let granted: Bool
          }

          let client = APIClient(tokenProvider: sessionStore)
          let _: ConnectionDTO = try await client.request(
            "connections/\(apiSlug)/device-permission",
            method: "POST",
            body: DevicePermissionPayload(granted: true)
          )
        } else {
          let oauthService = OAuthService(apiClient: APIClient(tokenProvider: sessionStore))
          try await oauthService.connect(apiSlug: apiSlug)
        }
        await loadConnectedTools()
      } catch {
        if let apiError = error as? APIError, apiError.code == "reminders_permission_denied", apiSlug == "apple-reminders" {
          await loadConnectedTools()
          return
        }
        toolsError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
      }
    }
  }

  private func connectionState(for connection: ConnectionDTO?) -> ToolConnectionState {
    guard let connection, connection.isActive else {
      return .notConnected
    }

    if connection.authorityMode == "DEVICE_PERMISSION" {
      let isGrantedOnCurrentDevice = connection.devicePermission?.isGrantedOnCurrentDevice ?? false
      if isGrantedOnCurrentDevice {
        return .connectedHere
      }

      let hasGrantedOnOtherDevices = connection.devicePermission?.hasGrantedOnOtherDevices ?? false
      return hasGrantedOnOtherDevices ? .connectedElsewhere : .notConnected
    }

    return .connectedHere
  }

  private func connectAction(for apiSlug: String, connectionState: ToolConnectionState) -> ToolConnectAction {
    guard connectionState != .connectedHere else {
      return .connect
    }

    guard apiSlug == "apple-reminders" else {
      return .connect
    }

    let status = EKEventStore.authorizationStatus(for: .reminder)
    if status == .denied || status == .restricted {
      return .openSettings
    }
    return .connect
  }

  private func openSettingsForTool(_ apiSlug: String) {
    guard apiSlug == "apple-reminders" else {
      return
    }
    guard let url = URL(string: UIApplication.openSettingsURLString) else {
      return
    }
    UIApplication.shared.open(url)
  }

  private var profileInitial: String {
    let email = sessionStore.user?.email ?? "U"
    guard let first = email.first else {
      return "U"
    }
    return String(first).uppercased()
  }

  #if INTERNAL_DEV_MENU
  private var isDevMenuVisible: Bool {
    DevMenuVisibility.isVisible(for: DevUserContext(userId: sessionStore.user?.id))
  }

  private func makeDevMenuRunner() -> DevMenuRunner {
    DevMenuRunner(
      sessionStore: sessionStore,
      apiClientFactory: { APIClient(tokenProvider: sessionStore) },
      pushServiceFactory: {
        PushService(
          apiClient: APIClient(tokenProvider: sessionStore),
          sessionStore: sessionStore
        )
      }
    )
  }
  #endif

  private func approvalStatusLabel(_ status: String) -> String {
    switch status {
    case "APPROVED":
      return "Approved"
    case "DENIED":
      return "Denied"
    case "EXPIRED":
      return "Expired"
    default:
      return status.capitalized
    }
  }

  @MainActor
  private func openApprovalFromPush(route: PushNotificationRoute) async {
    sessionStore.clearPendingPushRoute()
    approvalDecisionError = nil
    isRequestBodyExpanded = false

    do {
      let client = APIClient(tokenProvider: sessionStore)
      let activity: ActivityItemDTO = try await client.request("activity/\(route.requestId)")
      let approvalId = route.approvalRequestId ?? activity.approvalRequest?.id

      guard let approvalId else {
        return
      }

      let approval: ApprovalRequestDTO = try await client.request("approvals/\(approvalId)")
      selectedApproval = approval

      if approval.status == "PENDING" && !pendingApprovals.contains(where: { $0.id == approval.id }) {
        pendingApprovals.insert(approval, at: 0)
      }
    } catch {
      approvalDecisionError = (error as? LocalizedError)?.errorDescription ?? error.localizedDescription
    }
  }
}

private struct RequestPreview: View {
  let approval: ApprovalRequestDTO

  var body: some View {
    if shouldUseGoogleCalendarPreview {
      GoogleCalendarRequestPreview(approval: approval)
    } else {
      DefaultRequestPreview(approval: approval)
    }
  }

  private var shouldUseGoogleCalendarPreview: Bool {
    if approval.operationKey == "google-calendar:events.insert" {
      return true
    }
    guard approval.method.uppercased() == "POST", let requestUrl = approval.requestUrl else {
      return false
    }
    return requestUrl.contains("/calendar/v3/calendars/") && requestUrl.contains("/events")
  }
}

private struct DefaultRequestPreview: View {
  let approval: ApprovalRequestDTO

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Text("Request Preview")
        .font(.caption.weight(.semibold))
        .foregroundStyle(.secondary)

      Text(endpointDescription)
        .font(.subheadline.weight(.semibold))
        .foregroundStyle(.primary)

      VStack(alignment: .leading, spacing: 6) {
        Text("Parameters")
          .font(.caption.weight(.semibold))
          .foregroundStyle(.secondary)

        if parameters.isEmpty {
          Text("No parameters were provided.")
            .font(.footnote)
            .foregroundStyle(.secondary)
        } else {
          ForEach(Array(parameters.enumerated()), id: \.offset) { _, parameter in
            HStack(alignment: .firstTextBaseline, spacing: 8) {
              Text(parameter.name)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.primary)
              Text(parameter.value)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .lineLimit(2)
              Spacer(minLength: 0)
            }
          }
        }
      }
    }
    .padding(12)
    .background(Color(.secondarySystemBackground))
    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
  }

  private var endpointDescription: String {
    let actionSummary = approval.actionSummary?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    if !actionSummary.isEmpty {
      return actionSummary
    }
    return "\(approval.method.uppercased()) \(approval.endpoint)"
  }

  private var parameters: [(name: String, value: String)] {
    var rows: [(String, String)] = []

    if let requestUrl = approval.requestUrl, let components = URLComponents(string: requestUrl) {
      for item in components.queryItems ?? [] {
        rows.append(("query.\(item.name)", item.value ?? ""))
      }
    }

    if let body = approval.requestBodyValue?.anyValue as? [String: Any] {
      for (key, value) in body.sorted(by: { $0.key < $1.key }) {
        rows.append((key, stringify(value)))
      }
    }

    return Array(rows.prefix(8))
  }

  private func stringify(_ value: Any) -> String {
    switch value {
    case let string as String:
      return string
    case let number as NSNumber:
      return number.stringValue
    case let dict as [String: Any]:
      return "{\(dict.keys.sorted().joined(separator: ", "))}"
    case let array as [Any]:
      return "[\(array.count) item\(array.count == 1 ? "" : "s")]"
    default:
      return String(describing: value)
    }
  }
}

private struct GoogleCalendarRequestPreview: View {
  let approval: ApprovalRequestDTO

  var body: some View {
    if let event = eventPayload {
      VStack(alignment: .leading, spacing: 12) {
        HStack(spacing: 8) {
          Image(systemName: "calendar")
            .foregroundStyle(Color(red: 0.10, green: 0.41, blue: 0.95))
          Text("Google Calendar")
            .font(.caption.weight(.semibold))
            .foregroundStyle(.secondary)
        }

        HStack(spacing: 12) {
          VStack(spacing: 2) {
            Text(event.month)
              .font(.caption2.weight(.semibold))
              .foregroundStyle(.white.opacity(0.95))
            Text(event.day)
              .font(.title3.weight(.bold))
              .foregroundStyle(.white)
          }
          .frame(width: 56, height: 56)
          .background(Color(red: 0.10, green: 0.41, blue: 0.95))
          .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))

          VStack(alignment: .leading, spacing: 4) {
            Text(event.title)
              .font(.headline.weight(.semibold))
              .foregroundStyle(.primary)
              .lineLimit(2)
            Text(event.timeRange)
              .font(.footnote.weight(.semibold))
              .foregroundStyle(Color(red: 0.10, green: 0.41, blue: 0.95))
            if let location = event.location, !location.isEmpty {
              Text(location)
                .font(.footnote)
                .foregroundStyle(.secondary)
                .lineLimit(1)
            }
          }
          Spacer(minLength: 0)
        }

        if let description = event.description, !description.isEmpty {
          Text(description)
            .font(.footnote)
            .foregroundStyle(.secondary)
            .lineLimit(2)
        }

        if event.attendeeCount > 0 {
          Label("\(event.attendeeCount) attendee\(event.attendeeCount == 1 ? "" : "s")", systemImage: "person.2.fill")
            .font(.caption)
            .foregroundStyle(.secondary)
        }
      }
      .padding(12)
      .background(
        LinearGradient(
          colors: [Color(red: 0.95, green: 0.97, blue: 1.0), Color(.secondarySystemBackground)],
          startPoint: .topLeading,
          endPoint: .bottomTrailing
        )
      )
      .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
      .overlay(
        RoundedRectangle(cornerRadius: 14, style: .continuous)
          .stroke(Color(red: 0.75, green: 0.84, blue: 1.0), lineWidth: 1)
      )
    } else {
      DefaultRequestPreview(approval: approval)
    }
  }

  private var eventPayload: CalendarEventPreviewPayload? {
    guard let body = approval.requestBodyValue?.anyValue as? [String: Any] else {
      return nil
    }

    let startValue = dateString(from: body["start"])
    let endValue = dateString(from: body["end"])

    return CalendarEventPreviewPayload(
      title: (body["summary"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines).nonEmpty ?? "New event",
      description: body["description"] as? String,
      location: body["location"] as? String,
      day: dayLabel(from: startValue),
      month: monthLabel(from: startValue),
      timeRange: timeRangeLabel(start: startValue, end: endValue),
      attendeeCount: (body["attendees"] as? [Any])?.count ?? 0
    )
  }

  private func dateString(from value: Any?) -> String? {
    guard let dict = value as? [String: Any] else {
      return nil
    }
    if let dateTime = dict["dateTime"] as? String, !dateTime.isEmpty {
      return dateTime
    }
    if let date = dict["date"] as? String, !date.isEmpty {
      return date
    }
    return nil
  }

  private func monthLabel(from isoValue: String?) -> String {
    guard let date = parseDate(isoValue) else {
      return "DATE"
    }
    return monthFormatter.string(from: date).uppercased()
  }

  private func dayLabel(from isoValue: String?) -> String {
    guard let date = parseDate(isoValue) else {
      return "--"
    }
    return dayFormatter.string(from: date)
  }

  private func timeRangeLabel(start: String?, end: String?) -> String {
    guard let startDate = parseDate(start) else {
      return "Time not provided"
    }

    if isAllDayDate(start), let end, isAllDayDate(end) {
      return "All day"
    }

    let startText = timeFormatter.string(from: startDate)
    if let endDate = parseDate(end) {
      return "\(startText) – \(timeFormatter.string(from: endDate))"
    }
    return startText
  }

  private func isAllDayDate(_ value: String?) -> Bool {
    guard let value else {
      return false
    }
    return value.count == 10 && value.contains("-")
  }

  private func parseDate(_ value: String?) -> Date? {
    guard let value, !value.isEmpty else {
      return nil
    }
    if let date = iso8601WithFractional.date(from: value) {
      return date
    }
    if let date = iso8601.date(from: value) {
      return date
    }
    return ymdFormatter.date(from: value)
  }

  private var monthFormatter: DateFormatter {
    let formatter = DateFormatter()
    formatter.locale = .current
    formatter.dateFormat = "MMM"
    return formatter
  }

  private var dayFormatter: DateFormatter {
    let formatter = DateFormatter()
    formatter.locale = .current
    formatter.dateFormat = "d"
    return formatter
  }

  private var timeFormatter: DateFormatter {
    let formatter = DateFormatter()
    formatter.locale = .current
    formatter.timeStyle = .short
    formatter.dateStyle = .none
    return formatter
  }

  private var iso8601: ISO8601DateFormatter {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime]
    return formatter
  }

  private var iso8601WithFractional: ISO8601DateFormatter {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter
  }

  private var ymdFormatter: DateFormatter {
    let formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "yyyy-MM-dd"
    return formatter
  }

  private struct CalendarEventPreviewPayload {
    let title: String
    let description: String?
    let location: String?
    let day: String
    let month: String
    let timeRange: String
    let attendeeCount: Int
  }
}

private extension String {
  var nonEmpty: String? {
    isEmpty ? nil : self
  }
}

struct AgentPermissionCardModel: Identifiable, Hashable {
  let id: String
  let agentName: String
  let platform: String?
  let connectedAt: Date
  let lastUsedAt: Date?
}

struct ConnectedToolCardModel: Identifiable, Hashable {
  let id: String
  let connectionId: String?
  let apiSlug: String
  let name: String
  let iconUrl: String?
  let connectedAt: Date?
  let connectionState: ToolConnectionState
  let connectAction: ToolConnectAction

  var isConnected: Bool {
    connectionState == .connectedHere
  }

  var statusText: String {
    switch connectionState {
    case .connectedHere:
      if let connectedAt {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .short
        let relative = formatter.localizedString(for: connectedAt, relativeTo: Date())
        return "Connected \(relative)"
      }
      return "Connected"
    case .connectedElsewhere:
      return "Connected on another device"
    case .notConnected:
      return "Not connected"
    }
  }

  var connectButtonTitle: String {
    connectAction == .openSettings ? "Open Settings" : "Connect"
  }
}

enum ToolConnectionState: Hashable {
  case connectedHere
  case connectedElsewhere
  case notConnected

  var sortPriority: Int {
    switch self {
    case .connectedHere:
      return 0
    case .connectedElsewhere:
      return 1
    case .notConnected:
      return 2
    }
  }
}

enum ToolConnectAction: Hashable {
  case connect
  case openSettings
}

private struct SelectedAgentClientRoute: Identifiable, Hashable {
  let id: String
}

private struct SelectedConnectionRoute: Identifiable, Hashable {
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

@MainActor
final class RemindersExecutionService {
  struct ExecutionResult {
    let requestUrl: String?
    let result: String
    let resultReason: String
    let responseBodyJson: String?
  }

  private let store = EKEventStore()
  private let isoFormatterWithFractionalSeconds: ISO8601DateFormatter = {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter
  }()
  private let isoFormatterWithoutFractionalSeconds: ISO8601DateFormatter = {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime]
    return formatter
  }()
  private let gregorianCalendar = Calendar(identifier: .gregorian)

  private struct RemindersReminderIdOperationInput: Decodable {
    let reminderId: String
  }

  private struct RemindersUpdateOperationInput: Decodable {
    let reminderId: String
    let title: String?
    let notes: String?
    let dueDate: String?
    let isCompleted: Bool?
    let priority: ContractReminderPriority?
    let listId: String?
  }

  private struct RemindersCompleteOperationInput: Decodable {
    let reminderId: String
    let isCompleted: Bool?
  }

  private struct RemindersListOperationInput: Decodable {
    let listId: String?
    let includeCompleted: Bool?

    init(listId: String? = nil, includeCompleted: Bool? = nil) {
      self.listId = listId
      self.includeCompleted = includeCompleted
    }
  }

  func execute(approval: ApprovalRequestDTO) async throws -> ExecutionResult {
    guard let operationKey = approval.operationKey else {
      throw APIError(
        message: "Missing operation key for iOS reminders execution",
        code: "ios_reminders_unsupported"
      )
    }

    AppLogger.approvals.info(
      "Reminders execute start approvalId=\(approval.id, privacy: .public) operationKey=\(operationKey, privacy: .public)"
    )
    return try await execute(
      operationKey: operationKey,
      requestBodyValue: approval.requestBodyValue
    )
  }

  func execute(operationKey: String, requestBodyValue: JSONValue?) async throws -> ExecutionResult {
    let permissionService = RemindersPermissionService()
    try await permissionService.ensurePermissionGranted()
    AppLogger.approvals.info("Reminders permission granted for operationKey=\(operationKey, privacy: .public)")

    let payload = requestBodyValue?.anyValue as? [String: Any]

    switch operationKey {
    case "apple-reminders:reminders.create":
      AppLogger.approvals.info("Reminders execute branch=create")
      let body = try decodeRequiredBody(RemindersCreateRequest.self, payload: payload)
      let reminder = try createReminder(request: body)
      return try buildSuccessResult(operationKey: operationKey, responseBody: reminder)
    case "apple-reminders:reminders.update":
      AppLogger.approvals.info("Reminders execute branch=update")
      let input = try decodeRequiredBody(RemindersUpdateOperationInput.self, payload: payload)
      let body = RemindersUpdateRequest(
        title: input.title,
        notes: input.notes,
        dueDate: input.dueDate,
        isCompleted: input.isCompleted,
        priority: input.priority,
        listId: input.listId
      )
      let reminder = try await updateReminder(reminderId: input.reminderId, request: body)
      return try buildSuccessResult(operationKey: operationKey, responseBody: reminder)
    case "apple-reminders:reminders.complete":
      AppLogger.approvals.info("Reminders execute branch=complete")
      let input = try decodeRequiredBody(RemindersCompleteOperationInput.self, payload: payload)
      let body = RemindersCompleteRequest(isCompleted: input.isCompleted ?? true)
      let reminder = try await completeReminder(reminderId: input.reminderId, request: body)
      return try buildSuccessResult(operationKey: operationKey, responseBody: reminder)
    case "apple-reminders:reminders.delete":
      AppLogger.approvals.info("Reminders execute branch=delete")
      let input = try decodeRequiredBody(RemindersReminderIdOperationInput.self, payload: payload)
      let response = try await deleteReminder(reminderId: input.reminderId)
      return try buildSuccessResult(operationKey: operationKey, responseBody: response)
    case "apple-reminders:lists.list":
      AppLogger.approvals.info("Reminders execute branch=list-lists")
      let lists = fetchReminderLists()
      return try buildSuccessResult(operationKey: operationKey, responseBody: ReminderListsListResponse(data: lists))
    case "apple-reminders:reminders.get":
      AppLogger.approvals.info("Reminders execute branch=get-by-id")
      let input = try decodeRequiredBody(RemindersReminderIdOperationInput.self, payload: payload)
      let reminder = try await fetchReminder(reminderId: input.reminderId)
      return try buildSuccessResult(operationKey: operationKey, responseBody: reminderRecord(reminder))
    case "apple-reminders:reminders.list":
      AppLogger.approvals.info("Reminders execute branch=list-all")
      let input = try decodeBodyOrDefault(
        RemindersListOperationInput.self,
        payload: payload,
        defaultValue: .init()
      )
      let reminders = try await fetchAllReminders(
        listId: input.listId,
        includeCompleted: input.includeCompleted ?? true
      )
      let result = reminders.map(reminderRecord)
      AppLogger.approvals.info("Reminders list-all count=\(result.count, privacy: .public)")
      return try buildSuccessResult(operationKey: operationKey, responseBody: RemindersListResponse(data: result))
    default:
      throw APIError(
        message: "Unsupported iOS Reminders operation key: \(operationKey)",
        code: "ios_reminders_unsupported"
      )
    }
  }

  private func decodeRequiredBody<T: Decodable>(_ type: T.Type, payload: [String: Any]?) throws -> T {
    guard let payload else {
      throw APIError(message: "Request body is required", code: "ios_reminders_invalid_payload")
    }
    return try decodeBody(type, payload: payload)
  }

  private func decodeBodyOrDefault<T: Decodable>(_ type: T.Type, payload: [String: Any]?, defaultValue: T) throws -> T {
    guard let payload, !payload.isEmpty else {
      return defaultValue
    }
    return try decodeBody(type, payload: payload)
  }

  private func decodeBody<T: Decodable>(_ type: T.Type, payload: [String: Any]) throws -> T {
    let data = try JSONSerialization.data(withJSONObject: payload, options: [])
    do {
      return try JSONDecoder().decode(type, from: data)
    } catch {
      throw APIError(message: "Invalid request body: \(error.localizedDescription)", code: "ios_reminders_invalid_payload")
    }
  }

  private func createReminder(request: RemindersCreateRequest) throws -> ReminderRecord {
    AppLogger.approvals.info("Reminders create start")
    let reminder = EKReminder(eventStore: store)
    reminder.calendar = calendar(for: request.listId) ?? store.defaultCalendarForNewReminders()

    reminder.title = request.title.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !reminder.title.isEmpty else {
      throw APIError(message: "Reminder title is required", code: "ios_reminders_invalid_payload")
    }

    if let notes = request.notes {
      reminder.notes = notes
    }

    if let dueDate = request.dueDate {
      reminder.dueDateComponents = try dueDateComponents(from: dueDate)
    }

    if let priority = request.priority {
      reminder.priority = eventKitPriority(from: priority)
    }

    try store.save(reminder, commit: true)
    AppLogger.approvals.info(
      "Reminders create success id=\(reminder.calendarItemIdentifier, privacy: .public)"
    )
    return reminderRecord(reminder)
  }

  private func updateReminder(reminderId: String, request: RemindersUpdateRequest) async throws -> ReminderRecord {
    AppLogger.approvals.info("Reminders update start reminderId=\(reminderId, privacy: .public)")
    let reminder = try await fetchReminder(reminderId: reminderId)

    if let title = request.title {
      let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !trimmed.isEmpty else {
        throw APIError(message: "Reminder title cannot be empty", code: "ios_reminders_invalid_payload")
      }
      reminder.title = trimmed
    }

    if let notes = request.notes {
      reminder.notes = notes
    }

    if let dueDate = request.dueDate {
      reminder.dueDateComponents = try dueDateComponents(from: dueDate)
    }

    if let isCompleted = request.isCompleted {
      reminder.isCompleted = isCompleted
    }

    if let priority = request.priority {
      reminder.priority = eventKitPriority(from: priority)
    }

    if let listId = request.listId {
      if let calendar = calendar(for: listId) {
        reminder.calendar = calendar
      }
    }

    try store.save(reminder, commit: true)
    AppLogger.approvals.info("Reminders update success reminderId=\(reminderId, privacy: .public)")
    return reminderRecord(reminder)
  }

  private func completeReminder(reminderId: String, request: RemindersCompleteRequest) async throws -> ReminderRecord {
    let reminder = try await fetchReminder(reminderId: reminderId)
    reminder.isCompleted = request.isCompleted
    try store.save(reminder, commit: true)
    return reminderRecord(reminder)
  }

  private func deleteReminder(reminderId: String) async throws -> RemindersDeleteResponse {
    let reminder = try await fetchReminder(reminderId: reminderId)
    try store.remove(reminder, commit: true)
    return RemindersDeleteResponse(id: reminderId, deleted: true)
  }

  private func fetchReminderLists() -> [ReminderListRecord] {
    let calendars = store.calendars(for: .reminder)
    return calendars.map { calendar in
      ReminderListRecord(
        id: calendar.calendarIdentifier,
        title: calendar.title,
        sourceTitle: calendar.source.title,
        colorHex: nil
      )
    }
  }

  private func calendar(for listId: String?) -> EKCalendar? {
    guard let listId else {
      return nil
    }
    return store.calendars(for: .reminder).first(where: { $0.calendarIdentifier == listId })
  }

  private func dateComponents(from value: String) -> DateComponents? {
    let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)

    if let date = isoFormatterWithFractionalSeconds.date(from: trimmed)
      ?? isoFormatterWithoutFractionalSeconds.date(from: trimmed)
    {
      return Calendar.current.dateComponents([.year, .month, .day, .hour, .minute, .second], from: date)
    }

    let parts = trimmed.split(separator: "-")
    guard
      parts.count == 3,
      let year = Int(parts[0]),
      let month = Int(parts[1]),
      let day = Int(parts[2])
    else {
      return nil
    }

    var components = DateComponents()
    components.calendar = gregorianCalendar
    components.timeZone = TimeZone.current
    components.year = year
    components.month = month
    components.day = day

    guard gregorianCalendar.date(from: components) != nil else {
      return nil
    }

    return components
  }

  private func dueDateComponents(from value: String) throws -> DateComponents {
    guard let components = dateComponents(from: value) else {
      throw APIError(
        message: "Invalid dueDate. Use ISO datetime with timezone or date-only YYYY-MM-DD.",
        code: "ios_reminders_invalid_payload"
      )
    }
    return components
  }

  private func eventKitPriority(from value: ContractReminderPriority) -> Int {
    switch value {
    case .none, .unknown:
      return 0
    case .high:
      return 1
    case .medium:
      return 5
    case .low:
      return 9
    }
  }

  private func reminderPriority(from eventKitPriority: Int) -> (priority: ContractReminderPriority, raw: String?) {
    switch eventKitPriority {
    case 0:
      return (.none, nil)
    case 1 ... 4:
      return (.high, nil)
    case 5:
      return (.medium, nil)
    case 6 ... 9:
      return (.low, nil)
    default:
      return (.unknown, String(eventKitPriority))
    }
  }

  private func fetchReminder(reminderId: String) async throws -> EKReminder {
    AppLogger.approvals.info("Reminders fetch-by-id start reminderId=\(reminderId, privacy: .public)")
    if let direct = store.calendarItem(withIdentifier: reminderId) as? EKReminder {
      AppLogger.approvals.info("Reminders fetch-by-id hit direct lookup")
      return direct
    }

    AppLogger.approvals.info("Reminders fetch-by-id falling back to full scan")
    let reminders = try await fetchAllReminders()
    if let found = reminders.first(where: { $0.calendarItemIdentifier == reminderId }) {
      AppLogger.approvals.info("Reminders fetch-by-id found in scan")
      return found
    }

    throw APIError(message: "Reminder not found on device", code: "ios_reminders_not_found")
  }

  private func fetchAllReminders(listId: String? = nil, includeCompleted: Bool = true) async throws -> [EKReminder] {
    AppLogger.approvals.info("Reminders fetch-all start")
    let calendars = store.calendars(for: .reminder).filter { calendar in
      guard let listId else {
        return true
      }
      return calendar.calendarIdentifier == listId
    }
    AppLogger.approvals.info("Reminders fetch-all calendars count=\(calendars.count, privacy: .public)")
    if calendars.isEmpty {
      AppLogger.approvals.info("Reminders fetch-all no calendars, returning empty")
      return []
    }

    let reminderIds: [String] = try await withCheckedThrowingContinuation { continuation in
      let predicate = store.predicateForReminders(in: calendars)
      AppLogger.approvals.debug("Reminders fetch-all predicate created")
      let lock = NSLock()
      var didResume = false
      AppLogger.approvals.debug("Reminders fetch-all invoking EventKit fetchReminders")
      store.fetchReminders(matching: predicate) { reminders in
        lock.lock()
        defer { lock.unlock() }
        guard !didResume else {
          AppLogger.approvals.debug("Reminders fetch-all callback ignored (already resumed)")
          return
        }
        didResume = true
        let ids = (reminders ?? []).map(\.calendarItemIdentifier)
        AppLogger.approvals.info("Reminders fetch-all callback count=\(ids.count, privacy: .public)")
        continuation.resume(returning: ids)
      }
    }
    let reminders = reminderIds.compactMap { store.calendarItem(withIdentifier: $0) as? EKReminder }
    let filtered = includeCompleted ? reminders : reminders.filter { !$0.isCompleted }
    AppLogger.approvals.info("Reminders fetch-all rehydrated count=\(reminders.count, privacy: .public)")
    return filtered
  }

  private func buildSuccessResult<T: Encodable>(
    operationKey: String,
    responseBody: T
  ) throws -> ExecutionResult {
    AppLogger.approvals.info("Reminders buildSuccessResult operationKey=\(operationKey, privacy: .public)")
    let encoder = JSONEncoder()
    let data = try encoder.encode(responseBody)
    let json = String(data: data, encoding: .utf8)
    return ExecutionResult(
      requestUrl: nil,
      result: "SUCCESS",
      resultReason: "Request completed on iOS device",
      responseBodyJson: json
    )
  }

  private func reminderRecord(_ reminder: EKReminder) -> ReminderRecord {
    let dueDate = reminder.dueDateComponents
      .flatMap { Calendar.current.date(from: $0) }
      .map { isoFormatterWithFractionalSeconds.string(from: $0) }
    let priority = reminderPriority(from: reminder.priority)

    return ReminderRecord(
      id: reminder.calendarItemIdentifier,
      title: reminder.title,
      notes: reminder.notes,
      isCompleted: reminder.isCompleted,
      dueDate: dueDate,
      priority: priority.priority,
      priorityRaw: priority.raw,
      listId: reminder.calendar?.calendarIdentifier,
      listTitle: reminder.calendar?.title
    )
  }
}

@MainActor
private final class RemindersPermissionService {
  func ensurePermissionGranted() async throws {
    let store = EKEventStore()
    let status = EKEventStore.authorizationStatus(for: .reminder)
    AppLogger.approvals.info("Reminders permission status raw=\(status.rawValue, privacy: .public)")

    switch status {
    case .fullAccess, .authorized:
      AppLogger.approvals.info("Reminders permission already granted")
      return
    case .notDetermined, .writeOnly:
      AppLogger.approvals.info("Reminders requesting full access")
      let granted = try await store.requestFullAccessToReminders()
      AppLogger.approvals.info("Reminders requestFullAccess result=\(granted, privacy: .public)")
      guard granted else {
        throw APIError(message: "Reminders permission was not granted", code: "reminders_permission_denied")
      }
    case .denied, .restricted:
      AppLogger.approvals.error("Reminders permission denied/restricted")
      throw APIError(message: "Reminders permission is denied. Enable it in iOS Settings.", code: "reminders_permission_denied")
    @unknown default:
      AppLogger.approvals.error("Reminders permission unknown status=\(status.rawValue, privacy: .public)")
      throw APIError(message: "Unable to determine reminders permission status", code: "reminders_permission_unknown")
    }
  }
}
