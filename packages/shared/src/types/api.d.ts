export interface ApiRegistryEntry {
    slug: string;
    name: string;
    baseUrl: string;
    iconUrl?: string | null;
}
export interface ApiOperationDefinition {
    key: string;
    apiSlug: string;
    operationSlug: string;
    displayName?: string | null;
    httpMethod?: HttpMethod | null;
    method?: HttpMethod | null;
    pathPattern?: string | null;
    operationType: ApiOperationType;
    dangerLevel?: ApiOperationType;
    defaultApprovalMode: ApprovalMode;
    validApprovalModes: ApprovalMode[];
    description?: string | null;
}
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ApiOperationType = "READ" | "WRITE" | "UPDATE" | "DELETE";
export type ApprovalMode = "AUTO" | "MANUAL" | "BLOCK";
//# sourceMappingURL=api.d.ts.map
