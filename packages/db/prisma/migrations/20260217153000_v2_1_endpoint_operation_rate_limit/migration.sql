-- Rename endpoint semantics columns while preserving existing data.
ALTER TABLE "api_endpoints" RENAME COLUMN "method" TO "http_method";
ALTER TABLE "api_endpoints" ALTER COLUMN "http_method" DROP NOT NULL;

ALTER TYPE "DangerLevel" RENAME TO "ApiEndpointOperationType";
ALTER TABLE "api_endpoints" RENAME COLUMN "danger_level" TO "operation_type";

-- Add explicit agent platform enum and migrate existing platform values.
CREATE TYPE "AgentPlatform" AS ENUM ('CLAUDE', 'CHATGPT', 'OTHER');

UPDATE "agent_tokens"
SET "platform" = CASE
  WHEN "platform" IS NULL THEN 'OTHER'
  WHEN UPPER("platform") = 'CLAUDE' THEN 'CLAUDE'
  WHEN UPPER("platform") = 'CHATGPT' THEN 'CHATGPT'
  ELSE 'OTHER'
END;

ALTER TABLE "agent_tokens"
  ALTER COLUMN "platform" TYPE "AgentPlatform"
  USING "platform"::"AgentPlatform";

ALTER TABLE "agent_tokens"
  ALTER COLUMN "platform" SET DEFAULT 'OTHER',
  ALTER COLUMN "platform" SET NOT NULL;

ALTER TABLE "agent_tokens"
  ADD COLUMN "max_requests_per_hour" INTEGER NOT NULL DEFAULT 120;

-- Proxied request method is now optional and explicitly HTTP scoped.
ALTER TABLE "proxied_requests" RENAME COLUMN "method" TO "http_method";
ALTER TABLE "proxied_requests" ALTER COLUMN "http_method" DROP NOT NULL;

-- Add RATE_LIMITED request result.
ALTER TYPE "ProxiedRequestResult" ADD VALUE IF NOT EXISTS 'RATE_LIMITED';

-- Add updated_at audit timestamps for mutable records.
ALTER TABLE "proxied_requests"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "proxied_requests"
  ALTER COLUMN "updated_at" DROP DEFAULT;

ALTER TABLE "approval_requests"
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "approval_requests"
  ALTER COLUMN "updated_at" DROP DEFAULT;
