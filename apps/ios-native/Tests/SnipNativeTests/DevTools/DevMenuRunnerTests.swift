import XCTest
@testable import SnipNative

@MainActor
final class DevMenuRunnerTests: XCTestCase {
  func testClearSessionActionClearsAuthentication() async throws {
    let suiteName = "DevMenuRunnerClearSessionTests"
    let suite = UserDefaults(suiteName: suiteName)!
    suite.removePersistentDomain(forName: suiteName)

    let sessionStore = SessionStore(keychain: KeychainStore(), defaults: suite)
    sessionStore.updateSession(
      accessToken: "access_token_12345678",
      refreshToken: "refresh_token_12345678",
      accessTokenExpiresAt: Date().addingTimeInterval(3600),
      refreshTokenExpiresAt: Date().addingTimeInterval(7200),
      sessionId: "s1",
      userDeviceId: "d1",
      user: UserDTO(id: "u1", email: "u1@example.com", name: "U1")
    )

    let runner = DevMenuRunner(
      sessionStore: sessionStore,
      apiClientFactory: { APIClient(tokenProvider: sessionStore) },
      pushServiceFactory: { PushService(apiClient: APIClient(tokenProvider: sessionStore), sessionStore: sessionStore) }
    )

    let result = try await runner.execute(.clearSession)

    XCTAssertEqual(result.kind, .warning)
    XCTAssertFalse(sessionStore.isAuthenticated)
  }

  func testHealthPingActionUsesConfiguredBaseURL() async throws {
    let config = URLSessionConfiguration.ephemeral
    config.protocolClasses = [DevMenuMockURLProtocol.self]
    let session = URLSession(configuration: config)

    DevMenuMockURLProtocol.requestHandler = { request in
      XCTAssertEqual(request.url?.absoluteString, "https://example.com/health")
      let response = HTTPURLResponse(
        url: URL(string: "https://example.com/health")!,
        statusCode: 200,
        httpVersion: nil,
        headerFields: nil
      )!
      return (response, Data("ok".utf8))
    }

    let suiteName = "DevMenuRunnerHealthPingTests"
    let suite = UserDefaults(suiteName: suiteName)!
    suite.removePersistentDomain(forName: suiteName)
    let sessionStore = SessionStore(keychain: KeychainStore(), defaults: suite)

    let runner = DevMenuRunner(
      sessionStore: sessionStore,
      apiClientFactory: { APIClient(tokenProvider: sessionStore) },
      pushServiceFactory: { PushService(apiClient: APIClient(tokenProvider: sessionStore), sessionStore: sessionStore) },
      baseURLProvider: { URL(string: "https://example.com/")! },
      urlSession: session,
      pasteboardWriter: { _ in },
      remoteNotificationRegistrar: {}
    )

    let result = try await runner.execute(.healthPing)

    XCTAssertEqual(result.kind, .success)
    XCTAssertTrue(result.message.contains("Status: 200"))
  }
}

final class DevMenuMockURLProtocol: URLProtocol {
  static var requestHandler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

  override func startLoading() {
    guard let handler = Self.requestHandler else {
      fatalError("Handler not set")
    }

    do {
      let (response, data) = try handler(request)
      client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
      client?.urlProtocol(self, didLoad: data)
      client?.urlProtocolDidFinishLoading(self)
    } catch {
      client?.urlProtocol(self, didFailWithError: error)
    }
  }

  override func stopLoading() {}
}
