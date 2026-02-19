import Foundation

struct DevUserContext {
  let userId: String?
  let featureFlagEnabled: Bool?

  init(userId: String?, featureFlagEnabled: Bool? = nil) {
    self.userId = userId
    self.featureFlagEnabled = featureFlagEnabled
  }
}

enum DevMenuVisibility {
  static func isVisible(for context: DevUserContext) -> Bool {
    evaluate(
      isInternalBuild: isInternalBuild,
      plistEnabled: AppConfig.devMenuEnabled,
      userId: context.userId,
      featureFlagEnabled: context.featureFlagEnabled
    )
  }

  static func evaluate(
    isInternalBuild: Bool,
    plistEnabled: Bool,
    userId: String?,
    featureFlagEnabled: Bool?
  ) -> Bool {
    guard isInternalBuild, plistEnabled else {
      return false
    }

    guard let featureFlagEnabled else {
      return true
    }

    guard let userId, !userId.isEmpty else {
      return false
    }

    return featureFlagEnabled
  }

  #if INTERNAL_DEV_MENU
  private static let isInternalBuild = true
  #else
  private static let isInternalBuild = false
  #endif
}
