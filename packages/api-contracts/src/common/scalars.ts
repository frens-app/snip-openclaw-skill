import { z } from "zod"

export const NonEmptyStringSchema = z.string().trim().min(1)
export const IdentifierSchema = NonEmptyStringSchema

export const IsoDateTimeSchema = z
  .string()
  .datetime({ offset: true })

export const NullableIsoDateTimeSchema = IsoDateTimeSchema.nullable()

export const QueryValueSchema = z.union([z.string(), z.number(), z.boolean()])
export const QuerySchema = z.record(QueryValueSchema)

export const JsonPrimitiveSchema = z.union([z.string(), z.number(), z.boolean(), z.null()])

export const JsonValueSchema: z.ZodType<
  string | number | boolean | null | Record<string, unknown> | unknown[]
> = z.lazy(() => z.union([JsonPrimitiveSchema, z.record(JsonValueSchema), z.array(JsonValueSchema)]))

export const JsonObjectSchema = z.record(JsonValueSchema)
