import { ApiAuthorityMode, ApiExecutionLocation, DevicePlatform } from "@snip/db"

type ApprovalCapabilityInput = {
  proxiedRequest: {
    endpoint: {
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
  const endpoint = approval.proxiedRequest?.endpoint
  if (!endpoint) {
    return {
      canApproveOnThisDevice: true,
      approvalUnavailableReason: null
    }
  }

  const effectiveExecutionLocation = endpoint.executionLocation ?? endpoint.api.defaultExecutionLocation
  const effectiveAuthorityMode = endpoint.authorityMode ?? endpoint.api.defaultAuthorityMode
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
