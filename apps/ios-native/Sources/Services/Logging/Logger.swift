import OSLog

enum AppLogger {
  static let auth = Logger(subsystem: "lol.frens.snip", category: "auth")
  static let oauth = Logger(subsystem: "lol.frens.snip", category: "oauth")
  static let network = Logger(subsystem: "lol.frens.snip", category: "network")
  static let approvals = Logger(subsystem: "lol.frens.snip", category: "approvals")
  static let devtools = Logger(subsystem: "lol.frens.snip", category: "devtools")
}
