import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outputDir = path.resolve(__dirname, "../../../../apps/ios-native/Sources/Core/Generated/Contracts")

const reminderContractsSwift = `import Foundation

enum ContractReminderPriority: String, Codable {
  case none = "NONE"
  case low = "LOW"
  case medium = "MEDIUM"
  case high = "HIGH"
  case unknown = "UNKNOWN"
}

struct ReminderListRecord: Codable, Identifiable {
  let id: String
  let title: String
  let sourceTitle: String?
  let colorHex: String?
}

struct ReminderRecord: Codable, Identifiable {
  let id: String
  let title: String
  let notes: String?
  let isCompleted: Bool
  let dueDate: String?
  let priority: ContractReminderPriority?
  let priorityRaw: String?
  let listId: String?
  let listTitle: String?
}

struct ReminderListsListResponse: Codable {
  let data: [ReminderListRecord]
}

struct RemindersListResponse: Codable {
  let data: [ReminderRecord]
}

struct RemindersCreateRequest: Codable {
  let title: String
  let notes: String?
  let dueDate: String?
  let priority: ContractReminderPriority?
  let listId: String?
}

struct RemindersUpdateRequest: Codable {
  let title: String?
  let notes: String?
  let dueDate: String?
  let isCompleted: Bool?
  let priority: ContractReminderPriority?
  let listId: String?
}

struct RemindersCompleteRequest: Codable {
  let isCompleted: Bool

  init(isCompleted: Bool = true) {
    self.isCompleted = isCompleted
  }
}

struct RemindersDeleteResponse: Codable {
  let id: String
  let deleted: Bool
}
`

const googleCalendarSwift = `import Foundation

struct GoogleCalendarEventDateTimeContract: Codable {
  let date: String?
  let dateTime: String?
  let timeZone: String?
}

struct GoogleCalendarEventContract: Codable {
  let id: String?
  let status: String?
  let summary: String?
  let description: String?
  let location: String?
  let start: GoogleCalendarEventDateTimeContract?
  let end: GoogleCalendarEventDateTimeContract?
}
`

const gmailSwift = `import Foundation

struct GmailMessageContract: Codable {
  let id: String
  let threadId: String?
  let labelIds: [String]?
  let snippet: String?
  let historyId: String?
  let internalDate: String?
  let sizeEstimate: Int?
  let raw: String?
}
`

async function main() {
  await fs.mkdir(outputDir, { recursive: true })

  await Promise.all([
    fs.writeFile(path.join(outputDir, "RemindersContracts.swift"), reminderContractsSwift, "utf8"),
    fs.writeFile(path.join(outputDir, "GoogleCalendarContracts.swift"), googleCalendarSwift, "utf8"),
    fs.writeFile(path.join(outputDir, "GmailContracts.swift"), gmailSwift, "utf8"),
  ])
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
