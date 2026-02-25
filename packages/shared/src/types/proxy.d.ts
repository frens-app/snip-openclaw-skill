import type { ApprovalMode } from "./api.js";
export interface ProxyRequest {
    endpoint: string;
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: Record<string, unknown>;
    query?: Record<string, string | number | boolean>;
    threadId?: string;
    threadType?: "conversation" | "agent" | string;
}
export type ProxyResult = "PENDING_USER_APPROVAL" | "PENDING_EXECUTION" | "SUCCESS" | "USER_DECLINED" | "NO_PERMISSION" | "BLOCKED" | "RATE_LIMITED" | "EXPIRED" | "UPSTREAM_ERROR" | "TIMEOUT";
export interface ProxyResponse {
    requestUrl: string;
    requestBody?: Record<string, unknown>;
    responseBody: Record<string, unknown> | null;
    result: ProxyResult;
    resultReason: string;
    userContext?: string;
}
export interface AgentPermissionsResponse {
    agentLabel: string;
    platform: string;
    tokenExpiresAt: string | null;
    permissions: {
        apiName: string;
        apiSlug: string;
        endpointSlug: string;
        endpointDescription: string | null;
        httpMethod: string | null;
        method?: string | null;
        approvalMode: ApprovalMode;
        permissionExpiresAt: string | null;
    }[];
}
//# sourceMappingURL=proxy.d.ts.map
