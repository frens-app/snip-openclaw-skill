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
  struct DevicePermissionDTO: Codable {
    let isGrantedOnCurrentDevice: Bool
    let hasGrantedOnOtherDevices: Bool
  }

  let id: String
  let apiSlug: String
  let apiName: String
  let apiIconUrl: String?
  let authorityMode: String?
  let devicePermission: DevicePermissionDTO?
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
  let credentialType: String?
  let credentialStatus: String?
  let credentialNeedsReauthSince: Date?
  let credentialExpiresAt: Date?

  var isActive: Bool {
    status == "ACTIVE" && revokedAt == nil && disabledAt == nil
  }
}

struct ApiDTO: Codable, Identifiable {
  let slug: String
  let name: String
  let iconUrl: String?

  var id: String { slug }
}

struct ApprovalRequestDTO: Decodable, Identifiable {
  private struct OperationRequestSummaryDTO: Decodable {
    struct AgentClientSummaryDTO: Decodable {
      let label: String?
    }

    let method: String?
    let requestUrl: String?
    let requestBody: JSONValue?
    let operationKey: String?
    let agentClient: AgentClientSummaryDTO?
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
  let operationKey: String?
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
    case operationKey
    case operationRequest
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

    let operationRequest = try container.decodeIfPresent(OperationRequestSummaryDTO.self, forKey: .operationRequest)
    method = (try container.decodeIfPresent(String.self, forKey: .method)
      ?? operationRequest?.method
      ?? "REQUEST").uppercased()
    requestUrl = operationRequest?.requestUrl
    requestBodyValue = operationRequest?.requestBody
    requestBodyPretty = operationRequest?.requestBody?.prettyPrinted
    requesterLabel = operationRequest?.agentClient?.label
    requestingApiHost = URL(string: operationRequest?.requestUrl ?? "")?.host
    operationKey = try container.decodeIfPresent(String.self, forKey: .operationKey)
      ?? operationRequest?.operationKey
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
      (operationKey?.hasPrefix("apple-reminders:") ?? false) || urlSource.hasPrefix("/reminders")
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

struct AgentClientDTO: Codable, Identifiable {
  let id: String
  let label: String
  let platform: String?
  let activeBearerTokenPrefix: String?
  let maxRequestsPerHour: Int?
  let expiresAt: Date?
  let lastUsedAt: Date?
  let isRevoked: Bool
  let revokedAt: Date?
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
  let operationKey: String
  let operationSlug: String
  let displayName: String?
  let method: String
  let pathPattern: String?
  let dangerLevel: String
  let defaultApprovalMode: AgentApprovalMode?
  let validApprovalModes: [AgentApprovalMode]
  let description: String?

  var id: String { operationKey }
}

struct ApiWithOperationsDTO: Codable, Identifiable {
  let slug: String
  let name: String
  let operations: [PermissionEndpointDTO]

  var id: String { slug }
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
  let operationKey: String
  let operationSlug: String
  let displayName: String?
  let operationDescription: String?
  let apiSlug: String
  let apiName: String?
  let method: String
  let httpMethod: String?
  let pathPattern: String?
  let approvalMode: String
  let expiresAt: Date?
}

struct TokenRecentRequestDTO: Codable, Identifiable {
  let id: String
  let method: String
  let requestUrl: String?
  let result: String
  let createdAt: Date
  let durationMs: Int?
}

struct AgentClientDetailDTO: Codable, Identifiable {
  let id: String
  let label: String
  let platform: String?
  let activeBearerTokenPrefix: String?
  let maxRequestsPerHour: Int?
  let expiresAt: Date?
  let lastUsedAt: Date?
  let isRevoked: Bool
  let revokedAt: Date?
  let createdAt: Date
  let permissions: [AgentPermissionDTO]
  let recentRequests: [TokenRecentRequestDTO]
  let setupMessageVersion: String?
  let chatgptSetupMessage: String?
}

struct TokenPermissionsUpdatePayload: Encodable {
  struct Permission: Encodable {
    let operationKey: String
    let approvalMode: AgentApprovalMode
  }

  let permissions: [Permission]
}

struct PendingAgentGrantDTO: Codable {
  let userCode: String
  let status: String
  let platform: String
  let clientName: String?
  let deviceName: String?
  let agentName: String?
  let expiresAt: Date
  let createdAt: Date

  enum CodingKeys: String, CodingKey {
    case userCode = "user_code"
    case status
    case platform
    case clientName = "client_name"
    case deviceName = "device_name"
    case agentName = "agent_name"
    case expiresAt = "expires_at"
    case createdAt = "created_at"
  }
}

struct AgentGrantApprovalDTO: Codable {
  struct PermissionsSummary: Codable {
    let auto: [String]
    let manual: [String]
  }

  let status: String
  let agentClientId: String
  let permissionsSummary: PermissionsSummary

  enum CodingKeys: String, CodingKey {
    case status
    case agentClientId = "agent_client_id"
    case permissionsSummary = "permissions_summary"
  }
}

struct OAuthInitiateResponseDTO: Codable {
  let authorizationUrl: String
}

struct ActivityListDTO: Codable {
  let data: [ActivityItemDTO]
  let nextCursor: String?
}

struct ActivityItemDTO: Codable, Identifiable {
  struct AgentClientSummaryDTO: Codable {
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
  let agentClient: AgentClientSummaryDTO
  let approvalRequest: ApprovalSummaryDTO?
}

struct AgentCredentialRegenerateResponseDTO: Codable {
  let id: String
  let token: String
  let activeBearerTokenPrefix: String?
  let setupMessageVersion: String?
  let chatgptSetupMessage: String?
}

struct DeviceExecutionRequestDTO: Decodable {
  let requestId: String
  let operationKey: String
  let requestUrl: String?
  let method: String?
  let requestBody: JSONValue?

  var isAppleRemindersIOSRequest: Bool {
    operationKey.hasPrefix("apple-reminders:") || (requestUrl?.hasPrefix("/reminders") ?? false)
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
