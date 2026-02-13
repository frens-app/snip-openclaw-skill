import Foundation

enum DateDecoding {
  static let decoder: JSONDecoder = {
    let decoder = JSONDecoder()
    let iso8601 = ISO8601DateFormatter()
    iso8601.formatOptions = [.withInternetDateTime, .withFractionalSeconds]

    let fallback = ISO8601DateFormatter()
    fallback.formatOptions = [.withInternetDateTime]

    decoder.dateDecodingStrategy = .custom { container in
      let raw = try container.singleValueContainer().decode(String.self)
      if let withFractional = iso8601.date(from: raw) {
        return withFractional
      }
      if let withoutFractional = fallback.date(from: raw) {
        return withoutFractional
      }
      throw DecodingError.dataCorrupted(
        DecodingError.Context(codingPath: container.codingPath, debugDescription: "Invalid ISO8601 date: \(raw)")
      )
    }
    return decoder
  }()
}
