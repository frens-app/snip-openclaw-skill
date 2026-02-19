import fs from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { zodToJsonSchema } from "zod-to-json-schema"
import {
  AgentPermissionsResponseV2Schema,
  ProxyPollResponseV2Schema,
  ProxySubmitRequestV2Schema,
  ProxySubmitResponseV2Schema,
} from "../common/proxy.js"
import { listContractSchemas } from "../registry/endpointContracts.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const outputDir = path.resolve(__dirname, "../../generated/json-schema")

function schemaFileName(schemaId: string): string {
  return `${schemaId.replace(/[^a-zA-Z0-9._-]/g, "_")}.json`
}

async function main() {
  await fs.mkdir(outputDir, { recursive: true })

  const commonSchemas = [
    { schemaId: "proxy.v2.submit.request", schema: ProxySubmitRequestV2Schema },
    { schemaId: "proxy.v2.submit.response", schema: ProxySubmitResponseV2Schema },
    { schemaId: "proxy.v2.poll.response", schema: ProxyPollResponseV2Schema },
    { schemaId: "proxy.v2.permissions.response", schema: AgentPermissionsResponseV2Schema },
  ]

  const allSchemas = [...commonSchemas, ...listContractSchemas()]

  await Promise.all(
    allSchemas.map(async ({ schemaId, schema }) => {
      const jsonSchema = zodToJsonSchema(schema, {
        name: schemaId,
        target: "openApi3",
        $refStrategy: "none",
      })

      const outputPath = path.join(outputDir, schemaFileName(schemaId))
      await fs.writeFile(outputPath, `${JSON.stringify(jsonSchema, null, 2)}\n`, "utf8")
    })
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
