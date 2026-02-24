import Foundation

enum JSONValue: Decodable {
  case object([String: JSONValue])
  case array([JSONValue])
  case string(String)
  case number(Double)
  case bool(Bool)
  case null

  init(from decoder: Decoder) throws {
    if let container = try? decoder.container(keyedBy: DynamicCodingKeys.self) {
      var object: [String: JSONValue] = [:]
      for key in container.allKeys {
        object[key.stringValue] = try container.decode(JSONValue.self, forKey: key)
      }
      self = .object(object)
      return
    }

    if var unkeyedContainer = try? decoder.unkeyedContainer() {
      var array: [JSONValue] = []
      while !unkeyedContainer.isAtEnd {
        array.append(try unkeyedContainer.decode(JSONValue.self))
      }
      self = .array(array)
      return
    }

    let container = try decoder.singleValueContainer()
    if container.decodeNil() {
      self = .null
    } else if let value = try? container.decode(Bool.self) {
      self = .bool(value)
    } else if let value = try? container.decode(Double.self) {
      self = .number(value)
    } else if let value = try? container.decode(String.self) {
      self = .string(value)
    } else {
      throw DecodingError.dataCorruptedError(in: container, debugDescription: "Unsupported JSON value")
    }
  }

  var prettyPrinted: String? {
    guard let data = try? JSONSerialization.data(withJSONObject: toAny(), options: [.prettyPrinted]) else {
      return nil
    }
    return String(data: data, encoding: .utf8)
  }

  var anyValue: Any {
    toAny()
  }

  private func toAny() -> Any {
    switch self {
    case .object(let object):
      return object.mapValues { $0.toAny() }
    case .array(let array):
      return array.map { $0.toAny() }
    case .string(let value):
      return value
    case .number(let value):
      return value
    case .bool(let value):
      return value
    case .null:
      return NSNull()
    }
  }

  private struct DynamicCodingKeys: CodingKey {
    let stringValue: String
    let intValue: Int?

    init?(stringValue: String) {
      self.stringValue = stringValue
      intValue = nil
    }

    init?(intValue: Int) {
      stringValue = "\(intValue)"
      self.intValue = intValue
    }
  }
}

struct UserDTO: Codable {
  let id: String
  let email: String
  let name: String?
}

struct AuthSessionDTO: Codable {
  let accessToken: String
  let accessTokenExpiresAt: Date
  let refreshToken: String
  let refreshTokenExpiresAt: Date?
  let sessionId: String
  let userDeviceId: String
  let user: UserDTO
}

struct ConnectionDTO: Codable, Identifiable {
  let id: String
  let apiId: String
  let apiSlug: String
  let apiName: String
  let apiIconUrl: String?
  let scopes: [String]
  let status: String
  let revokedAt: Date?
  let disabledAt: Date?
  let disabledReasonCode: String?
  let disabledReason: String?
  let userContext: String?
  let externalAccountRef: String?
  let lastRefreshedAt: Date?
  let refreshFailCount: Int?
  let lastRefreshError: String?
  let createdAt: Date
  let updatedAt: Date
  let accessTokenExpiresAt: Date?

  var isActive: Bool {
    status == "ACTIVE" && revokedAt == nil && disabledAt == nil
  }
}

struct ApiDTO: Codable, Identifiable {
  let id: String
  let slug: String
  let name: String
  let iconUrl: String?
}

struct ApprovalRequestDTO: Decodable, Identifiable {
  private struct ProxiedRequestSummaryDTO: Decodable {
    struct AgentTokenSummaryDTO: Decodable {
      let label: String?
    }

    let method: String?
    let requestUrl: String?
    let requestBody: JSONValue?
    let endpointContractKey: String?
    let agentToken: AgentTokenSummaryDTO?
  }

  let id: String
  let status: String
  let endpoint: String
  let method: String
  let createdAt: Date
  let actionSummary: String?
  let requestUrl: String?
  let requestingApiHost: String?
  let requesterLabel: String?
  let requestBodyPretty: String?
  let requestBodyValue: JSONValue?
  let endpointContractKey: String?
  let permissionSummary: String
  let isAppleRemindersIOSRequest: Bool
  let canApproveOnThisDevice: Bool
  let approvalUnavailableReason: String?

  private enum CodingKeys: String, CodingKey {
    case id
    case status
    case endpoint
    case method
    case createdAt
    case actionSummary
    case endpointContractKey
    case proxiedRequest
    case canApproveOnThisDevice
    case approvalUnavailableReason
  }

  init(from decoder: Decoder) throws {
    let container = try decoder.container(keyedBy: CodingKeys.self)

    id = try container.decode(String.self, forKey: .id)
    status = try container.decode(String.self, forKey: .status)
    createdAt = try container.decode(Date.self, forKey: .createdAt)
    actionSummary = try container.decodeIfPresent(String.self, forKey: .actionSummary)
    canApproveOnThisDevice = try container.decodeIfPresent(Bool.self, forKey: .canApproveOnThisDevice) ?? true
    approvalUnavailableReason = try container.decodeIfPresent(String.self, forKey: .approvalUnavailableReason)

    let proxiedRequest = try container.decodeIfPresent(ProxiedRequestSummaryDTO.self, forKey: .proxiedRequest)
    method = (try container.decodeIfPresent(String.self, forKey: .method)
      ?? proxiedRequest?.method
      ?? "REQUEST").uppercased()
    requestUrl = proxiedRequest?.requestUrl
    requestBodyValue = proxiedRequest?.requestBody
    requestBodyPretty = proxiedRequest?.requestBody?.prettyPrinted
    requesterLabel = proxiedRequest?.agentToken?.label
    requestingApiHost = URL(string: proxiedRequest?.requestUrl ?? "")?.host
    endpointContractKey = try container.decodeIfPresent(String.self, forKey: .endpointContractKey)
      ?? proxiedRequest?.endpointContractKey
    endpoint = try container.decodeIfPresent(String.self, forKey: .endpoint)
      ?? requestUrl
      ?? actionSummary
      ?? "Pending approval"

    let permission = actionSummary?.trimmingCharacters(in: .whitespacesAndNewlines)
    if let permission, !permission.isEmpty {
      permissionSummary = permission
    } else {
      permissionSummary = "\(method) \(endpoint)"
    }

    let urlSource = requestUrl ?? endpoint
    isAppleRemindersIOSRequest =
      (endpointContractKey?.hasPrefix("apple-reminders:") ?? false) || urlSource.hasPrefix("/reminders")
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
  let maxRequestsPerHour: Int?
  let expiresAt: Date?
  let lastUsedAt: Date?
  let isRevoked: Bool
  let createdAt: Date
  let requestCount: Int?
}

enum AgentApprovalMode: String, Codable, CaseIterable {
  case auto = "AUTO"
  case manual = "MANUAL"
  case block = "BLOCK"
}

enum NotificationPermissionStatusValue: String, Codable {
  case unknown = "UNKNOWN"
  case enabled = "ENABLED"
  case disabled = "DISABLED"
}

struct PermissionEndpointDTO: Codable, Identifiable {
  let id: String
  let slug: String
  let method: String
  let pathPattern: String
  let dangerLevel: String
  let defaultApprovalMode: AgentApprovalMode?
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
  let setupMessageVersion: String?
  let chatgptSetupMessage: String?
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
  let maxRequestsPerHour: Int?
  let expiresAt: Date?
  let isRevoked: Bool
  let createdAt: Date
  let permissions: [AgentPermissionDTO]
  let recentRequests: [TokenRecentRequestDTO]
  let setupMessageVersion: String?
  let chatgptSetupMessage: String?
}

struct TokenPermissionsUpdatePayload: Encodable {
  struct Permission: Encodable {
    let endpointId: String
    let approvalMode: AgentApprovalMode
  }

  let permissions: [Permission]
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

  struct ApprovalSummaryDTO: Codable {
    let id: String
    let status: String
    let respondedAt: Date?
    let expiresAt: Date
  }

  let id: String
  let requestUrl: String?
  let method: String?
  let result: String?
  let statusCode: Int?
  let createdAt: Date
  let agentToken: AgentTokenSummaryDTO
  let approvalRequest: ApprovalSummaryDTO?
}

struct DeviceExecutionRequestDTO: Decodable {
  let requestId: String
  let requestUrl: String
  let method: String
  let requestBody: JSONValue?
  let endpointContractKey: String?

  var isAppleRemindersIOSRequest: Bool {
    (endpointContractKey?.hasPrefix("apple-reminders:") ?? false) || requestUrl.hasPrefix("/reminders")
  }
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
