import Foundation

struct EmptyBody: Encodable {}

@MainActor
protocol TokenProviding: AnyObject {
  var authToken: String? { get }
  func accessTokenForRequest() async throws -> String?
  func forceRefreshAccessToken() async throws -> String?
}

extension TokenProviding {
  func accessTokenForRequest() async throws -> String? {
    authToken
  }

  func forceRefreshAccessToken() async throws -> String? {
    authToken
  }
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

    let encodedBody = try body.map { try encoder.encode($0) }
    let initialAuthToken: String?
    if let token {
      initialAuthToken = token
    } else {
      initialAuthToken = try await tokenProvider?.accessTokenForRequest()
    }
    let firstAttempt = try await performRequest(
      url: url,
      method: method,
      bodyData: encodedBody,
      authToken: initialAuthToken
    )

    if firstAttempt.response.statusCode == 401, token == nil, let tokenProvider {
      let refreshedAuthToken = try await tokenProvider.forceRefreshAccessToken()
      if let refreshedAuthToken, refreshedAuthToken != initialAuthToken {
        let retryAttempt = try await performRequest(
          url: url,
          method: method,
          bodyData: encodedBody,
          authToken: refreshedAuthToken
        )
        return try decodeResponse(data: retryAttempt.data, response: retryAttempt.response)
      }
    }

    return try decodeResponse(data: firstAttempt.data, response: firstAttempt.response)
  }

  private func performRequest(
    url: URL,
    method: String,
    bodyData: Data?,
    authToken: String?
  ) async throws -> (data: Data, response: HTTPURLResponse) {
    var request = URLRequest(url: url)
    request.httpMethod = method

    if let authToken {
      request.setValue("Bearer \(authToken)", forHTTPHeaderField: "Authorization")
    }

    if let bodyData {
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.httpBody = bodyData
    }

    let (data, response) = try await session.data(for: request)
    guard let httpResponse = response as? HTTPURLResponse else {
      throw URLError(.badServerResponse)
    }

    return (data, httpResponse)
  }

  private func decodeResponse<T: Decodable>(
    data: Data,
    response: HTTPURLResponse
  ) throws -> T {
    if !(200 ... 299).contains(response.statusCode) {
      if let error = try? decoder.decode(APIError.self, from: data) {
        throw error
      }
      throw APIError(message: "Request failed with status \(response.statusCode)", code: "http_\(response.statusCode)")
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
