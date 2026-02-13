import Foundation

struct EmptyBody: Encodable {}

@MainActor
protocol TokenProviding: AnyObject {
  var authToken: String? { get }
}

@MainActor
final class APIClient {
  private let baseURL: URL
  private let session: URLSession
  private let encoder = JSONEncoder()
  private let decoder = DateDecoding.decoder
  private weak var tokenProvider: TokenProviding?

  init(baseURL: URL = AppConfig.apiBaseURL, session: URLSession = .shared, tokenProvider: TokenProviding? = nil) {
    self.baseURL = baseURL
    self.session = session
    self.tokenProvider = tokenProvider
  }

  func request<T: Decodable, Body: Encodable>(
    _ path: String,
    method: String = "GET",
    body: Body? = nil,
    token: String? = nil
  ) async throws -> T {
    guard let url = URL(string: path, relativeTo: baseURL)?.absoluteURL else {
      throw APIError(message: "Invalid request path: \(path)", code: nil)
    }
    var request = URLRequest(url: url)
    request.httpMethod = method

    let authToken = token ?? tokenProvider?.authToken
    if let authToken {
      request.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
    }

    if let body {
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = try encoder.encode(body)
    }

    let (data, response) = try await session.data(for: request)
    guard let httpResponse = response as? HTTPURLResponse else {
      throw URLError(.badServerResponse)
    }

    if !(200 ... 299).contains(httpResponse.statusCode) {
      if let error = try? decoder.decode(APIError.self, from: data) {
        throw error
      }
      throw APIError(message: "Request failed with status \(httpResponse.statusCode)", code: nil)
    }

    if T.self == EmptyResponse.self {
      return EmptyResponse() as! T
    }

    return try decoder.decode(T.self, from: data)
  }

  func request<T: Decodable>(
    _ path: String,
    method: String = "GET",
    token: String? = nil
  ) async throws -> T {
    try await request(path, method: method, body: Optional<EmptyBody>.none, token: token)
  }
}

struct EmptyResponse: Decodable {}
