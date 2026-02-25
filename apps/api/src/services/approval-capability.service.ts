import { ApiAuthorityMode, ApiExecutionLocation, DevicePlatform } from "@snip/db"

type ApprovalCapabilityInput = {
  operationRequest: {
    operation: {
      executionLocation: ApiExecutionLocation | null
      authorityMode: ApiAuthorityMode | null
      api: {
        defaultExecutionLocation: ApiExecutionLocation
        defaultAuthorityMode: ApiAuthorityMode
      }
    } | null
  } | null
}

export type ApprovalCapability = {
  canApproveOnThisDevice: boolean
  approvalUnavailableReason: string | null
}

export function getApprovalCapability(
  approval: ApprovalCapabilityInput,
  devicePlatform: DevicePlatform | null
): ApprovalCapability {
  const operation = approval.operationRequest?.operation
  if (!operation) {
    return {
      canApproveOnThisDevice: true,
      approvalUnavailableReason: null
    }
  }

  const effectiveExecutionLocation = operation.executionLocation ?? operation.api.defaultExecutionLocation
  const effectiveAuthorityMode = operation.authorityMode ?? operation.api.defaultAuthorityMode
  const requiresIOSDeviceApproval =
    effectiveExecutionLocation === "IOS_DEVICE" || effectiveAuthorityMode === "DEVICE_PERMISSION"

  if (requiresIOSDeviceApproval && devicePlatform !== DevicePlatform.IOS) {
    return {
      canApproveOnThisDevice: false,
      approvalUnavailableReason: "This request can't be approved on this device. Use an iOS device."
    }
  }

  return {
    canApproveOnThisDevice: true,
    approvalUnavailableReason: null
  }
}
