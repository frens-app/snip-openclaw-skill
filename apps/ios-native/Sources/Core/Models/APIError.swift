import Foundation

struct APIError: LocalizedError, Decodable {
  let message: String
  let code: String?

  var errorDescription: String? {
    message
  }
}
