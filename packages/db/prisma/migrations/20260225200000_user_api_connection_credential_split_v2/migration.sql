-- CreateEnum
CREATE TYPE "UserApiCredentialType" AS ENUM ('OAUTH2', 'BEARER_TOKEN');

-- CreateEnum
CREATE TYPE "UserApiCredentialStatus" AS ENUM ('ACTIVE', 'NEEDS_REAUTH', 'ERROR');

-- CreateTable
CREATE TABLE "user_api_connection_credentials" (
    "id" UUID NOT NULL,
    "user_api_connection_id" UUID NOT NULL,
    "credential_type" "UserApiCredentialType" NOT NULL,
    "encrypted_access_token" BYTEA,
    "access_token_iv" BYTEA,
    "access_token_expires_at" TIMESTAMP(3),
    "encrypted_refresh_token" BYTEA,
    "refresh_token_iv" BYTEA,
    "refresh_token_expires_at" TIMESTAMP(3),
    "last_refreshed_at" TIMESTAMP(3),
    "refresh_fail_count" INTEGER NOT NULL DEFAULT 0,
    "last_refresh_error" TEXT,
    "encrypted_bearer_token" BYTEA,
    "bearer_token_iv" BYTEA,
    "credential_version" INTEGER NOT NULL DEFAULT 1,
    "status" "UserApiCredentialStatus" NOT NULL DEFAULT 'ACTIVE',
    "expires_at" TIMESTAMP(3),
    "needs_reauth_since" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_api_connection_credentials_pkey" PRIMARY KEY ("id")
);

-- Backfill OAuth credentials from existing connection token columns.
INSERT INTO "user_api_connection_credentials" (
    "id",
    "user_api_connection_id",
    "credential_type",
    "encrypted_access_token",
    "access_token_iv",
    "access_token_expires_at",
    "encrypted_refresh_token",
    "refresh_token_iv",
    "refresh_token_expires_at",
    "last_refreshed_at",
    "refresh_fail_count",
    "last_refresh_error",
    "credential_version",
    "status",
    "needs_reauth_since",
    "created_at",
    "updated_at"
)
SELECT
    uac."id",
    uac."id",
    'OAUTH2'::"UserApiCredentialType",
    uac."encrypted_access_token",
    uac."access_token_iv",
    uac."access_token_expires_at",
    uac."encrypted_refresh_token",
    uac."refresh_token_iv",
    uac."refresh_token_expires_at",
    uac."last_refreshed_at",
    uac."refresh_fail_count",
    uac."last_refresh_error",
    uac."credential_version",
    CASE
      WHEN uac."status" = 'ACTIVE' THEN 'ACTIVE'::"UserApiCredentialStatus"
      WHEN uac."status" IN ('NEEDS_REAUTH', 'ERROR') THEN 'NEEDS_REAUTH'::"UserApiCredentialStatus"
      ELSE 'ACTIVE'::"UserApiCredentialStatus"
    END,
    CASE
      WHEN uac."status" IN ('NEEDS_REAUTH', 'ERROR') THEN uac."updated_at"
      ELSE NULL
    END,
    uac."created_at",
    uac."updated_at"
FROM "user_api_connections" uac
JOIN "apis" a ON a."slug" = uac."api_slug"
WHERE a."default_authority_mode" = 'OAUTH2';

-- Normalize legacy connection health states before enum rewrite.
UPDATE "user_api_connections"
SET "status" = 'ACTIVE'
WHERE "status" IN ('NEEDS_REAUTH', 'ERROR');

-- AlterEnum UserApiConnectionStatus: remove NEEDS_REAUTH/ERROR, add DISABLED.
CREATE TYPE "UserApiConnectionStatus_new" AS ENUM ('ACTIVE', 'REVOKED', 'DISABLED');

ALTER TABLE "user_api_connections"
  ALTER COLUMN "status" DROP DEFAULT;

ALTER TABLE "user_api_connections"
  ALTER COLUMN "status" TYPE "UserApiConnectionStatus_new"
  USING (
    CASE
      WHEN "status"::text = 'REVOKED' THEN 'REVOKED'
      WHEN "status"::text = 'DISABLED' THEN 'DISABLED'
      ELSE 'ACTIVE'
    END
  )::"UserApiConnectionStatus_new";

DROP TYPE "UserApiConnectionStatus";
ALTER TYPE "UserApiConnectionStatus_new" RENAME TO "UserApiConnectionStatus";

ALTER TABLE "user_api_connections"
  ALTER COLUMN "status" SET DEFAULT 'ACTIVE';

-- AlterEnum OperationRequestResult: add UPSTREAM_AUTH_EXPIRED.
ALTER TYPE "OperationRequestResult" ADD VALUE IF NOT EXISTS 'UPSTREAM_AUTH_EXPIRED';

-- Remove migrated credential columns from user_api_connections.
ALTER TABLE "user_api_connections"
  DROP COLUMN "encrypted_access_token",
  DROP COLUMN "access_token_iv",
  DROP COLUMN "access_token_expires_at",
  DROP COLUMN "encrypted_refresh_token",
  DROP COLUMN "refresh_token_iv",
  DROP COLUMN "refresh_token_expires_at",
  DROP COLUMN "credential_version",
  DROP COLUMN "last_refreshed_at",
  DROP COLUMN "refresh_fail_count",
  DROP COLUMN "last_refresh_error";

-- CreateIndex
CREATE UNIQUE INDEX "user_api_connection_credentials_user_api_connection_id_key" ON "user_api_connection_credentials"("user_api_connection_id");

-- CreateIndex
CREATE INDEX "user_api_connection_credentials_status_idx" ON "user_api_connection_credentials"("status");

-- AddForeignKey
ALTER TABLE "user_api_connection_credentials" ADD CONSTRAINT "user_api_connection_credentials_user_api_connection_id_fkey" FOREIGN KEY ("user_api_connection_id") REFERENCES "user_api_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
