import XCTest
@testable import SnipNative

@MainActor
final class SessionStoreTests: XCTestCase {
  func testSessionStateTransitions() {
    let suite = UserDefaults(suiteName: "SessionStoreTests")!
    suite.removePersistentDomain(forName: "SessionStoreTests")

    let store = SessionStore(keychain: KeychainStore(), defaults: suite)
    let user = UserDTO(id: "u1", email: "a@example.com", name: "A")
    store.updateSession(token: "token", user: user)

    XCTAssertTrue(store.isAuthenticated)
    XCTAssertEqual(store.user?.email, "a@example.com")

    store.clearSession()
    XCTAssertFalse(store.isAuthenticated)
    XCTAssertNil(store.user)
  }
}
