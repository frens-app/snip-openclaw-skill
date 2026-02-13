import Foundation

struct UserDTO: Codable {
  let id: String
  let email: String
  let name: String?
}

struct SessionDTO: Codable {
  let token: String
  let user: UserDTO
}

struct ConnectionDTO: Codable, Identifiable {
  let id: String
  let apiId: String
  let apiSlug: String
  let apiName: String
  let apiIconUrl: String?
  let scopes: [String]
  let isActive: Bool
  let revokedAt: Date?
  let userContext: String?
  let createdAt: Date
  let updatedAt: Date
  let tokenExpiresAt: Date?
}

struct ApiDTO: Codable, Identifiable {
  let id: String
  let slug: String
  let name: String
  let authType: String
  let iconUrl: String?
}

struct ApprovalRequestDTO: Decodable, Identifiable {
  private struct ProxiedRequestSummaryDTO: Decodable {
    let method: String?
    let requestUrl: String?
  }

  let id: String
  let status: String
  let endpoint: String
  let method: String
  let createdAt: Date
  let actionSummary: String?

  private enum CodingKeys: String, CodingKey {
    case id
    case status
    case endpoint
    case method
    case createdAt
    case actionSummary
    case proxiedRequest
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)

    id = try container.decode(String.self, forKey: .id)
    status = try container.decode(String.self, forKey: .status)
    createdAt = try container.decode(Date.self, forKey: .createdAt)
    actionSummary = try container.decodeIfPresent(String.self, forKey: .actionSummary)

    let proxiedRequest = try container.decodeIfPresent(ProxiedRequestSummaryDTO.self, forKey: .proxiedRequest)
    method = try container.decodeIfPresent(String.self, forKey: .method)
      ?? proxiedRequest?.method
      ?? "REQUEST"
    endpoint = try container.decodeIfPresent(String.self, forKey: .endpoint)
      ?? proxiedRequest?.requestUrl
      ?? actionSummary
      ?? "Pending approval"
  }
}

struct ApprovalListDTO: Decodable {
  let data: [ApprovalRequestDTO]
  let nextCursor: String?
}

enum ApprovalDecision: String, Codable {
  case approved = "APPROVED"
  case denied = "DENIED"
}

struct AgentTokenDTO: Codable, Identifiable {
  let id: String
  let label: String
  let platform: String?
  let expiresAt: Date?
  let lastUsedAt: Date?
  let isRevoked: Bool
  let createdAt: Date
  let requestCount: Int?
}

enum AgentApprovalMode: String, Codable, CaseIterable {
  case auto = "AUTO"
  case notify = "NOTIFY"
  case block = "BLOCK"
}

struct PermissionEndpointDTO: Codable, Identifiable {
  let id: String
  let slug: String
  let method: String
  let pathPattern: String
  let dangerLevel: String
  let validApprovalModes: [AgentApprovalMode]
  let description: String?
}

struct ApiWithEndpointsDTO: Codable, Identifiable {
  let id: String
  let slug: String
  let name: String
  let endpoints: [PermissionEndpointDTO]
}

struct TokenCreateResponseDTO: Codable {
  let id: String
  let token: String
  let label: String
  let createdAt: Date
}

struct AgentPermissionDTO: Codable, Identifiable {
  let id: String
  let endpointId: String?
  let endpointSlug: String
  let endpointDescription: String?
  let apiSlug: String
  let apiName: String?
  let method: String
  let approvalMode: String
  let expiresAt: Date?
}

struct TokenRecentRequestDTO: Codable, Identifiable {
  let id: String
  let method: String
  let requestUrl: String
  let result: String
  let createdAt: Date
  let durationMs: Int?
}

struct AgentTokenDetailDTO: Codable, Identifiable {
  let id: String
  let token: String
  let label: String
  let platform: String?
  let expiresAt: Date?
  let isRevoked: Bool
  let createdAt: Date
  let permissions: [AgentPermissionDTO]
  let recentRequests: [TokenRecentRequestDTO]
}

struct OAuthInitiateResponseDTO: Codable {
  let authorizationUrl: String
}

struct ActivityListDTO: Codable {
  let data: [ActivityItemDTO]
  let nextCursor: String?
}

struct ActivityItemDTO: Codable, Identifiable {
  struct AgentTokenSummaryDTO: Codable {
    let id: String
    let label: String
    let platform: String?
  }

  let id: String
  let requestUrl: String?
  let method: String?
  let result: String?
  let statusCode: Int?
  let createdAt: Date
  let agentToken: AgentTokenSummaryDTO
}

struct ProxyRequest: Codable {
  let endpoint: String
  let method: String
  let payload: [String: String]?
}

struct ProxyResponse: Codable {
  let status: Int
  let body: String?
}

struct ProxyResult: Codable, Identifiable {
  let id: String
  let endpoint: String
  let method: String
  let statusCode: Int
  let createdAt: Date
}
