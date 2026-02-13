import Foundation

@MainActor
final class SessionStore: ObservableObject, TokenProviding {
  @Published private(set) var authToken: String?
  @Published private(set) var user: UserDTO?

  private let keychain: KeychainStore
  private let defaults: UserDefaults

  var isAuthenticated: Bool {
    authToken?.isEmpty == false
  }

  init(keychain: KeychainStore = KeychainStore(), defaults: UserDefaults = .standard) {
    self.keychain = keychain
    self.defaults = defaults
    restore()
  }

  func restore() {
    authToken = try? keychain.get(.sessionToken)
    if let userData = defaults.data(forKey: "session.user") {
      user = try? JSONDecoder().decode(UserDTO.self, from: userData)
    }
  }

  func updateSession(token: String, user: UserDTO) {
    authToken = token
    self.user = user
    try? keychain.set(token, for: .sessionToken)
    defaults.set(try? JSONEncoder().encode(user), forKey: "session.user")
  }

  func clearSession() {
    authToken = nil
    user = nil
    keychain.delete(.sessionToken)
    defaults.removeObject(forKey: "session.user")
  }
}
