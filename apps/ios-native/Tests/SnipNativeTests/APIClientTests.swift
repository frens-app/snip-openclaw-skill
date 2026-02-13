import XCTest
@testable import SnipNative

final class APIClientTests: XCTestCase {
  func testNon2xxThrowsApiError() async {
    let config = URLSessionConfiguration.ephemeral
    config.protocolClasses = [MockURLProtocol.self]
    let session = URLSession(configuration: config)

    MockURLProtocol.requestHandler = { _ in
      let response = HTTPURLResponse(url: URL(string: "https://example.com")!, statusCode: 401, httpVersion: nil, headerFields: nil)!
      let data = Data("{\"message\":\"Unauthorized\"}".utf8)
      return (response, data)
    }

    let client = APIClient(baseURL: URL(string: "https://example.com")!, session: session)

    do {
      let _: EmptyResponse = try await client.request("auth/me")
      XCTFail("Expected throw")
    } catch let error as APIError {
      XCTAssertEqual(error.message, "Unauthorized")
    } catch {
      XCTFail("Unexpected error \(error)")
    }
  }
}

final class MockURLProtocol: URLProtocol {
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
