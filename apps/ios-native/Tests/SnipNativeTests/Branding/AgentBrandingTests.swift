import XCTest
@testable import SnipNative

final class AgentBrandingTests: XCTestCase {
  func testKnownThemeResolvesByID() {
    let theme = AgentBranding.theme(for: "OPENAI_CODEX")

    XCTAssertEqual(theme.id, "OPENAI_CODEX")
    XCTAssertEqual(theme.displayName, "OpenAI Codex")
  }

  func testFallbackForUnknownTheme() {
    let theme = AgentBranding.theme(for: "NOT_A_REAL_AGENT")

    XCTAssertEqual(theme.id, "FALLBACK")
    XCTAssertEqual(theme.displayName, "Default")
  }

  func testFallbackForNilTheme() {
    let theme = AgentBranding.theme(for: nil)

    XCTAssertEqual(theme.id, "FALLBACK")
  }
}
