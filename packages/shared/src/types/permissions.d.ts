import type { ApprovalMode } from "./api";
export interface PermissionGrantInput {
    endpointId: string;
    approvalMode: ApprovalMode;
    expiresAt?: string | null;
}
export interface TokenPermissionSummary {
    id: string;
    endpointId: string;
    endpointSlug: string;
    apiSlug: string;
    method: string;
    approvalMode: ApprovalMode;
    expiresAt: string | null;
}
//# sourceMappingURL=permissions.d.ts.map