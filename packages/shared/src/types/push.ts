export interface ProxyRequestInfoPushData {
  type: "proxy_request_info"
  requestId: string
  action: string
  agent: string
  service: string
}

export interface ProxyRequestApprovalPushData {
  type: "proxy_request_approval"
  requestId: string
  approvalRequestId: string
  action: string
  agent: string
  service: string
  summary: string
}

export interface ProxyRequestExecutePushData {
  type: "proxy_request_execute"
  requestId: string
  action: string
  agent: string
  service: string
  stage: "silent" | "fallback"
}

export type PushData = ProxyRequestInfoPushData | ProxyRequestApprovalPushData | ProxyRequestExecutePushData
