import XCTest
@testable import SnipNative

final class DevMenuVisibilityTests: XCTestCase {
  func testEvaluateRequiresInternalBuildAndPlistEnabled() {
    XCTAssertFalse(
      DevMenuVisibility.evaluate(
        isInternalBuild: false,
        plistEnabled: true,
        userId: "u1",
        featureFlagEnabled: nil
      )
    )

    XCTAssertFalse(
      DevMenuVisibility.evaluate(
        isInternalBuild: true,
        plistEnabled: false,
        userId: "u1",
        featureFlagEnabled: nil
      )
    )

    XCTAssertTrue(
      DevMenuVisibility.evaluate(
        isInternalBuild: true,
        plistEnabled: true,
        userId: nil,
        featureFlagEnabled: nil
      )
    )
  }

  func testEvaluateRespectsFeatureFlagWhenProvided() {
    XCTAssertFalse(
      DevMenuVisibility.evaluate(
        isInternalBuild: true,
        plistEnabled: true,
        userId: nil,
        featureFlagEnabled: true
      )
    )

    XCTAssertFalse(
      DevMenuVisibility.evaluate(
        isInternalBuild: true,
        plistEnabled: true,
        userId: "u1",
        featureFlagEnabled: false
      )
    )

    XCTAssertTrue(
      DevMenuVisibility.evaluate(
        isInternalBuild: true,
        plistEnabled: true,
        userId: "u1",
        featureFlagEnabled: true
      )
    )
  }
}
