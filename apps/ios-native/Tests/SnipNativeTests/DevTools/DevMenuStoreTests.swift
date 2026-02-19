import XCTest
@testable import SnipNative

@MainActor
final class DevMenuStoreTests: XCTestCase {
  func testRunPublishesSuccessResult() async {
    let store = DevMenuStore(executor: StubExecutor(result: .success("ok")))

    await store.run(.healthPing)

    XCTAssertFalse(store.isRunning)
    XCTAssertEqual(store.lastResult?.title, "ok")
    XCTAssertEqual(store.lastResult?.kind, .success)
    XCTAssertNil(store.lastError)
  }

  func testRunPublishesError() async {
    let store = DevMenuStore(executor: StubExecutor(result: .failure(APIError(message: "nope", code: nil))))

    await store.run(.healthPing)

    XCTAssertFalse(store.isRunning)
    XCTAssertNil(store.lastResult)
    XCTAssertEqual(store.lastError, "nope")
  }
}

@MainActor
private final class StubExecutor: DevMenuExecuting {
  enum ResultMode {
    case success(String)
    case failure(Error)
  }

  private let mode: ResultMode

  init(result: ResultMode) {
    self.mode = result
  }

  func execute(_ action: DevMenuAction) async throws -> DevMenuResult {
    switch mode {
    case .success(let title):
      return DevMenuResult(title: title, message: "done", kind: .success)
    case .failure(let error):
      throw error
    }
  }
}
