export type ApiAuthType = "oauth2" | "api_key";
export interface ApiRegistryEntry {
    id: string;
    slug: string;
    name: string;
    baseUrl: string;
    authType: ApiAuthType;
    iconUrl?: string | null;
}
export interface ApiEndpointDefinition {
    id: string;
    apiId: string;
    apiSlug: string;
    slug: string;
    method: HttpMethod;
    pathPattern: string;
    dangerLevel: DangerLevel;
    defaultApprovalMode: ApprovalMode;
    description?: string | null;
}
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type DangerLevel = "READ" | "WRITE" | "UPDATE" | "DELETE";
export type ApprovalMode = "AUTO" | "NOTIFY" | "BLOCK";
//# sourceMappingURL=api.d.ts.map