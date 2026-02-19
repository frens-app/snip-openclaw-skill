export interface ProxyRequestInfoPushData {
    type: "proxy_request_info";
    requestId: string;
    action: string;
    agent: string;
    service: string;
}
export interface ProxyRequestApprovalPushData {
    type: "proxy_request_approval";
    requestId: string;
    approvalRequestId: string;
    action: string;
    agent: string;
    service: string;
    summary: string;
}
export type PushData = ProxyRequestInfoPushData | ProxyRequestApprovalPushData;
//# sourceMappingURL=push.d.ts.map
