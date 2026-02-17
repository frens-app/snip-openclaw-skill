export interface ApiRegistryEntry {
    id: string;
    slug: string;
    name: string;
    baseUrl: string;
    iconUrl?: string | null;
}
export interface ApiEndpointDefinition {
    id: string;
    apiId: string;
    apiSlug: string;
    slug: string;
    httpMethod?: HttpMethod | null;
    method?: HttpMethod | null;
    pathPattern: string;
    operationType: ApiEndpointOperationType;
    dangerLevel?: ApiEndpointOperationType;
    defaultApprovalMode: ApprovalMode;
    validApprovalModes: ApprovalMode[];
    description?: string | null;
}
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type ApiEndpointOperationType = "READ" | "WRITE" | "UPDATE" | "DELETE";
export type ApprovalMode = "AUTO" | "MANUAL" | "BLOCK";
//# sourceMappingURL=api.d.ts.map
