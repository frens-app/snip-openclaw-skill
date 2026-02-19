import Foundation

enum AppConfig {
  static var apiBaseURL: URL {
    guard
      let value = Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String,
      let url = URL(string: value)
    else {
      fatalError("Missing or invalid API_BASE_URL")
    }
    return url
  }

  static var googleIOSClientID: String {
    (Bundle.main.object(forInfoDictionaryKey: "GOOGLE_IOS_CLIENT_ID") as? String) ?? ""
  }

  static var googleServerClientID: String {
    (Bundle.main.object(forInfoDictionaryKey: "GOOGLE_SERVER_CLIENT_ID") as? String) ?? ""
  }

  static var googleReversedClientID: String {
    (Bundle.main.object(forInfoDictionaryKey: "GOOGLE_REVERSED_CLIENT_ID") as? String) ?? ""
  }

  static var devMenuEnabled: Bool {
    guard let value = Bundle.main.object(forInfoDictionaryKey: "DEV_MENU_ENABLED") else {
      return false
    }
    if let boolValue = value as? Bool {
      return boolValue
    }
    if let stringValue = value as? String {
      return NSString(string: stringValue).boolValue
    }
    return false
  }
}
