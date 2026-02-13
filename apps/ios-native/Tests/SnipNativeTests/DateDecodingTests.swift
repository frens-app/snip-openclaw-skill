import XCTest
@testable import SnipNative

final class DateDecodingTests: XCTestCase {
  func testDecodesFractionalDate() throws {
    let json = "{\"id\":\"1\",\"endpoint\":\"/x\",\"method\":\"GET\",\"statusCode\":200,\"createdAt\":\"2026-02-13T15:01:02.123Z\"}"
    let data = Data(json.utf8)
    _ = try DateDecoding.decoder.decode(ProxyResult.self, from: data)
  }

  func testDecodesPlainIsoDate() throws {
    let json = "{\"id\":\"1\",\"endpoint\":\"/x\",\"method\":\"GET\",\"statusCode\":200,\"createdAt\":\"2026-02-13T15:01:02Z\"}"
    let data = Data(json.utf8)
    _ = try DateDecoding.decoder.decode(ProxyResult.self, from: data)
  }
}
