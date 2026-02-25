import { ENDPOINT_CONTRACTS } from "./endpointContracts.js"
import type { EndpointContract, ProviderMetadata } from "./types.js"

const PROVIDER_METADATA: ProviderMetadata[] = [
  {
    slug: "google-gmail",
    name: "Google Gmail",
    baseUrl: "https://gmail.googleapis.com",
    iconUrl: "https://images.icon-icons.com/2631/PNG/512/gmail_new_logo_icon_159149.png",
    defaultAutoPollIntervalMs: 1000,
    defaultExecutionLocation: "SERVER_PROVIDER",
    defaultAuthorityMode: "OAUTH2",
    oauthConfig: {
      authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: [
        "https://www.googleapis.com/auth/gmail.readonly",
        "https://www.googleapis.com/auth/gmail.send",
        "https://www.googleapis.com/auth/gmail.modify"
      ]
    }
  },
  {
    slug: "google-calendar",
    name: "Google Calendar",
    baseUrl: "https://www.googleapis.com",
    iconUrl: "https://ssl.gstatic.com/calendar/images/dynamiclogo_2020q4/calendar_13_2x.png",
    defaultAutoPollIntervalMs: 500,
    defaultExecutionLocation: "SERVER_PROVIDER",
    defaultAuthorityMode: "OAUTH2",
    oauthConfig: {
      authUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: ["https://www.googleapis.com/auth/calendar"]
    }
  },
  {
    slug: "apple-reminders",
    name: "Apple Reminders",
    baseUrl: "device://eventkit/reminders",
    iconUrl:
      "https://help.apple.com/assets/6901605F8932D743590C1052/6901606051F5017DF90CB67F/en_US/e80a0db07aa2b3fc9a59429945fe082a.png",
    defaultAutoPollIntervalMs: 1000,
    defaultExecutionLocation: "IOS_DEVICE",
    defaultAuthorityMode: "DEVICE_PERMISSION"
  }
]

export type ProviderRegistryEntry = {
  slug: string
  name: string
  baseUrl: string
  iconUrl: string
  defaultAutoPollIntervalMs: number
  defaultExecutionLocation: "SERVER_PROVIDER" | "IOS_DEVICE"
  defaultAuthorityMode: "OAUTH2" | "DEVICE_PERMISSION"
  oauthConfig?: Record<string, unknown>
  endpoints: Array<
    Pick<
      EndpointContract,
      | "key"
      | "httpMethod"
      | "pathPattern"
      | "description"
      | "operationType"
      | "defaultApprovalMode"
      | "validApprovalModes"
      | "autoPollIntervalMs"
      | "executionLocation"
      | "authorityMode"
      | "requestBodySchemaId"
      | "querySchemaId"
      | "responseSchemaId"
      | "pathParamsSchemaId"
      | "operationArgsSchemaId"
    > & {
      slug: string
      displayName?: string
    }
  >
}

export const PROVIDER_REGISTRY: ProviderRegistryEntry[] = PROVIDER_METADATA.map((provider) => ({
  ...provider,
  endpoints: ENDPOINT_CONTRACTS
    .filter((contract) => contract.apiSlug === provider.slug)
    .map((contract) => ({
      key: contract.key,
      slug: contract.operationSlug,
      ...(contract.displayName !== undefined ? { displayName: contract.displayName } : {}),
      httpMethod: contract.httpMethod,
      pathPattern: contract.pathPattern,
      description: contract.description,
      operationType: contract.operationType,
      defaultApprovalMode: contract.defaultApprovalMode,
      validApprovalModes: contract.validApprovalModes,
      ...(contract.autoPollIntervalMs !== undefined ? { autoPollIntervalMs: contract.autoPollIntervalMs } : {}),
      executionLocation: contract.executionLocation,
      authorityMode: contract.authorityMode,
      requestBodySchemaId: contract.requestBodySchemaId,
      querySchemaId: contract.querySchemaId,
      responseSchemaId: contract.responseSchemaId,
      pathParamsSchemaId: contract.pathParamsSchemaId,
      operationArgsSchemaId: contract.operationArgsSchemaId
    }))
}))
