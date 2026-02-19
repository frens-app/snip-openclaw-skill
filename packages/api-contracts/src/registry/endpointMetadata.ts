import { appleRemindersEndpointMetadata } from "../providers/apple/reminders/metadata.js"
import { googleCalendarEndpointMetadata } from "../providers/google/calendar/metadata.js"
import { googleGmailEndpointMetadata } from "../providers/google/gmail/metadata.js"
import type { EndpointContractMetadata } from "./types.js"

export const ENDPOINT_CONTRACT_METADATA: EndpointContractMetadata[] = [
  ...googleGmailEndpointMetadata,
  ...googleCalendarEndpointMetadata,
  ...appleRemindersEndpointMetadata
]

export const ENDPOINT_CONTRACT_METADATA_BY_KEY = new Map(
  ENDPOINT_CONTRACT_METADATA.map((endpoint) => [endpoint.key, endpoint])
)
