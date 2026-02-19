import SwiftUI
@preconcurrency import EventKit

struct AppleRemindersTestingView: View {
  @StateObject private var viewModel = AppleRemindersTestingViewModel()

  var body: some View {
    List {
      Section("Isolation") {
        Text("This screen does not auto-fetch permissions on load. Use the buttons below to probe behavior step-by-step.")
          .font(.footnote)
          .foregroundStyle(.secondary)
      }

      Section("Reminders Permission") {
        LabeledContent("Permission status", value: viewModel.remindersPermissionStatus)
          .font(.subheadline)

        Button {
          viewModel.refreshRemindersPermissionStatus()
        } label: {
          Label("Refresh Permission Status", systemImage: "arrow.clockwise")
        }
        .disabled(viewModel.isBusy)

        Button {
          Task { await viewModel.enableReminders() }
        } label: {
          Label("Enable Reminders", systemImage: "checkmark.shield")
        }
        .disabled(viewModel.isBusy)
      }

      Section("Endpoint: POST /reminders") {
        TextField("Title", text: $viewModel.reminderTitle)
        TextField("Notes (optional)", text: $viewModel.reminderNotes, axis: .vertical)
          .lineLimit(2 ... 4)

        Button {
          Task { await viewModel.createReminder() }
        } label: {
          Label("Create Reminder", systemImage: "plus.circle")
        }
        .disabled(viewModel.isBusy)
      }

      Section("Endpoint: GET /reminders") {
        Button {
          Task { await viewModel.listReminders() }
        } label: {
          Label("List All Reminders", systemImage: "list.bullet")
        }
        .disabled(viewModel.isBusy)
      }

      Section("Endpoint: GET /reminders/{id}") {
        TextField("Reminder ID", text: $viewModel.reminderID)
          .textInputAutocapitalization(.never)
          .autocorrectionDisabled()

        Button {
          Task { await viewModel.fetchReminderByID() }
        } label: {
          Label("Fetch Reminder By ID", systemImage: "magnifyingglass")
        }
        .disabled(viewModel.isBusy || viewModel.reminderID.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
      }

      if !viewModel.resultOutput.isEmpty {
        Section("Result") {
          Text(viewModel.resultOutput)
            .font(.system(.footnote, design: .monospaced))
            .textSelection(.enabled)
        }
      }
    }
    .navigationTitle("Apple Reminders Testing")
  }
}

@MainActor
private final class AppleRemindersTestingViewModel: ObservableObject {
  @Published var remindersPermissionStatus = "Not fetched"
  @Published var reminderTitle = ""
  @Published var reminderNotes = ""
  @Published var reminderID = ""
  @Published var resultOutput = ""
  @Published var isBusy = false

  private let remindersService = AppleRemindersTestingService()

  func refreshRemindersPermissionStatus() {
    AppLogger.devtools.info("AppleRemindersTesting refresh permission status requested")
    Task {
      remindersPermissionStatus = await remindersService.remindersPermissionStatusLabel()
      AppLogger.devtools.info("AppleRemindersTesting refresh permission status result=\(self.remindersPermissionStatus, privacy: .public)")
    }
  }

  func enableReminders() async {
    AppLogger.devtools.info("AppleRemindersTesting enable reminders start")
    isBusy = true
    defer { isBusy = false }

    do {
      let granted = try await remindersService.requestRemindersPermission()
      AppLogger.devtools.info("AppleRemindersTesting enable reminders granted=\(granted, privacy: .public)")
      if granted {
        resultOutput = "Reminders permission granted."
      } else {
        resultOutput = "Reminders permission was not granted."
      }
    } catch {
      AppLogger.devtools.error("AppleRemindersTesting enable reminders failed error=\(error.localizedDescription, privacy: .public)")
      resultOutput = "Failed to enable reminders: \(error.localizedDescription)"
    }

    remindersPermissionStatus = await remindersService.remindersPermissionStatusLabel()
    AppLogger.devtools.info("AppleRemindersTesting enable reminders end status=\(self.remindersPermissionStatus, privacy: .public)")
  }

  func createReminder() async {
    AppLogger.devtools.info("AppleRemindersTesting create reminder tapped")
    await runEndpoint {
      try await self.remindersService.createReminder(
        title: self.reminderTitle,
        notes: self.reminderNotes.isEmpty ? nil : self.reminderNotes
      )
    }
  }

  func listReminders() async {
    AppLogger.devtools.info("AppleRemindersTesting list reminders tapped")
    await runEndpoint {
      try await self.remindersService.listReminders()
    }
  }

  func fetchReminderByID() async {
    AppLogger.devtools.info("AppleRemindersTesting fetch reminder by id tapped id=\(self.reminderID, privacy: .public)")
    await runEndpoint {
      try await self.remindersService.getReminder(
        reminderId: self.reminderID.trimmingCharacters(in: .whitespacesAndNewlines)
      )
    }
  }

  private func runEndpoint(_ operation: () async throws -> String) async {
    AppLogger.devtools.debug("AppleRemindersTesting endpoint run start")
    isBusy = true
    defer { isBusy = false }

    do {
      resultOutput = try await operation()
      AppLogger.devtools.debug("AppleRemindersTesting endpoint run success")
    } catch {
      AppLogger.devtools.error("AppleRemindersTesting endpoint run failed error=\((error as? LocalizedError)?.errorDescription ?? error.localizedDescription, privacy: .public)")
      resultOutput = "Request failed: \((error as? LocalizedError)?.errorDescription ?? error.localizedDescription)"
    }
  }
}

private actor AppleRemindersTestingService {
  private let store = EKEventStore()

  func remindersPermissionStatusLabel() -> String {
    let status = EKEventStore.authorizationStatus(for: .reminder)
    AppLogger.devtools.info("AppleRemindersTesting reminders permission status raw=\(status.rawValue, privacy: .public)")
    return status.label
  }

  func requestRemindersPermission() async throws -> Bool {
    AppLogger.devtools.info("AppleRemindersTesting requesting reminders full access")
    let granted = try await store.requestFullAccessToReminders()
    AppLogger.devtools.info("AppleRemindersTesting request reminders full access granted=\(granted, privacy: .public)")
    return granted
  }

  func createReminder(title: String, notes: String?) async throws -> String {
    AppLogger.devtools.info("AppleRemindersTesting create reminder start")
    try await ensureRemindersAccess()

    let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmedTitle.isEmpty else {
      throw AppleRemindersTestingError("Reminder title is required.")
    }

    guard let calendar = store.defaultCalendarForNewReminders() else {
      throw AppleRemindersTestingError("No default reminder calendar is available on this device.")
    }

    let reminder = EKReminder(eventStore: store)
    reminder.calendar = calendar
    reminder.title = trimmedTitle
    reminder.notes = notes

    try store.save(reminder, commit: true)
    AppLogger.devtools.info("AppleRemindersTesting create reminder saved id=\(reminder.calendarItemIdentifier, privacy: .public)")

    return try toPrettyJSON([
      "endpoint": "POST /reminders",
      "data": reminderPayload(reminder)
    ])
  }

  func listReminders() async throws -> String {
    AppLogger.devtools.info("AppleRemindersTesting list reminders start")
    try await ensureRemindersAccess()
    let reminders = try await fetchAllReminders()
    AppLogger.devtools.info("AppleRemindersTesting list reminders count=\(reminders.count, privacy: .public)")

    return try toPrettyJSON([
      "endpoint": "GET /reminders",
      "count": reminders.count,
      "data": reminders.map(reminderPayload)
    ])
  }

  func getReminder(reminderId: String) async throws -> String {
    AppLogger.devtools.info("AppleRemindersTesting get reminder start id=\(reminderId, privacy: .public)")
    try await ensureRemindersAccess()

    guard !reminderId.isEmpty else {
      throw AppleRemindersTestingError("Reminder ID is required.")
    }

    let reminder = try await fetchReminder(reminderId: reminderId)
    AppLogger.devtools.info("AppleRemindersTesting get reminder success id=\(reminderId, privacy: .public)")
    return try toPrettyJSON([
      "endpoint": "GET /reminders/\(reminderId)",
      "data": reminderPayload(reminder)
    ])
  }

  private func ensureRemindersAccess() async throws {
    let status = EKEventStore.authorizationStatus(for: .reminder)
    AppLogger.devtools.info("AppleRemindersTesting ensure access status raw=\(status.rawValue, privacy: .public)")

    switch status {
    case .fullAccess, .authorized:
      AppLogger.devtools.info("AppleRemindersTesting ensure access already granted")
      return
    case .notDetermined, .writeOnly:
      AppLogger.devtools.info("AppleRemindersTesting ensure access requesting full access")
      let granted = try await store.requestFullAccessToReminders()
      AppLogger.devtools.info("AppleRemindersTesting ensure access request result=\(granted, privacy: .public)")
      guard granted else {
        AppLogger.devtools.error("AppleRemindersTesting ensure access denied by user")
        throw AppleRemindersTestingError("Reminders permission was not granted.")
      }
    case .denied, .restricted:
      AppLogger.devtools.error("AppleRemindersTesting ensure access denied/restricted")
      throw AppleRemindersTestingError("Reminders permission is denied. Enable it in iOS Settings.")
    @unknown default:
      AppLogger.devtools.error("AppleRemindersTesting ensure access unknown status=\(status.rawValue, privacy: .public)")
      throw AppleRemindersTestingError("Unknown reminders permission status: \(status.rawValue)")
    }
  }

  private func fetchReminder(reminderId: String) async throws -> EKReminder {
    AppLogger.devtools.debug("AppleRemindersTesting fetch reminder begin id=\(reminderId, privacy: .public)")
    if let direct = store.calendarItem(withIdentifier: reminderId) as? EKReminder {
      AppLogger.devtools.debug("AppleRemindersTesting fetch reminder direct hit id=\(reminderId, privacy: .public)")
      return direct
    }

    AppLogger.devtools.debug("AppleRemindersTesting fetch reminder fallback to list-all id=\(reminderId, privacy: .public)")
    let reminders = try await fetchAllReminders()
    if let found = reminders.first(where: { $0.calendarItemIdentifier == reminderId }) {
      AppLogger.devtools.debug("AppleRemindersTesting fetch reminder found in fallback id=\(reminderId, privacy: .public)")
      return found
    }

    AppLogger.devtools.error("AppleRemindersTesting fetch reminder not found id=\(reminderId, privacy: .public)")
    throw AppleRemindersTestingError("Reminder not found.")
  }

  private func fetchAllReminders() async throws -> [EKReminder] {
    AppLogger.devtools.info("AppleRemindersTesting fetch all reminders begin")
    let calendars = store.calendars(for: .reminder)
    AppLogger.devtools.info("AppleRemindersTesting fetch all calendars count=\(calendars.count, privacy: .public)")
    guard !calendars.isEmpty else {
      AppLogger.devtools.info("AppleRemindersTesting fetch all no calendars returning empty")
      return []
    }

    let reminderIds: [String] = await withCheckedContinuation { continuation in
      let predicate = store.predicateForReminders(in: calendars)
      AppLogger.devtools.debug("AppleRemindersTesting fetch all predicate created")
      let lock = NSLock()
      var didResume = false
      store.fetchReminders(matching: predicate) { reminders in
        lock.lock()
        defer { lock.unlock() }
        guard !didResume else {
          AppLogger.devtools.debug("AppleRemindersTesting fetch all callback ignored (already resumed)")
          return
        }
        didResume = true
        let ids = (reminders ?? []).map(\.calendarItemIdentifier)
        AppLogger.devtools.info("AppleRemindersTesting fetch all callback count=\(ids.count, privacy: .public)")
        continuation.resume(returning: ids)
      }
    }

    let rehydrated = reminderIds.compactMap { store.calendarItem(withIdentifier: $0) as? EKReminder }
    AppLogger.devtools.info("AppleRemindersTesting fetch all rehydrated count=\(rehydrated.count, privacy: .public)")
    return rehydrated
  }

  private func reminderPayload(_ reminder: EKReminder) -> [String: Any] {
    [
      "id": reminder.calendarItemIdentifier,
      "title": reminder.title ?? "",
      "notes": reminder.notes ?? NSNull(),
      "isCompleted": reminder.isCompleted
    ]
  }

  private func toPrettyJSON(_ object: [String: Any]) throws -> String {
    let data = try JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted, .sortedKeys])
    return String(data: data, encoding: .utf8) ?? "{}"
  }
}

private struct AppleRemindersTestingError: LocalizedError {
  let message: String

  init(_ message: String) {
    self.message = message
  }

  var errorDescription: String? {
    message
  }
}

private extension EKAuthorizationStatus {
  var label: String {
    switch self {
    case .notDetermined:
      return "notDetermined"
    case .denied:
      return "denied"
    case .authorized:
      return "authorized"
    case .restricted:
      return "restricted"
    case .fullAccess:
      return "fullAccess"
    case .writeOnly:
      return "writeOnly"
    @unknown default:
      return "unknown(\(rawValue))"
    }
  }
}
