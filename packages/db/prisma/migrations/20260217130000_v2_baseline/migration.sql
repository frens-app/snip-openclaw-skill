-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "AuthService" AS ENUM ('GOOGLE', 'APPLE');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('IOS', 'ANDROID', 'MACOS', 'WEB');

-- CreateEnum
CREATE TYPE "PushProvider" AS ENUM ('APNS');

-- CreateEnum
CREATE TYPE "ApiExecutionLocation" AS ENUM ('SERVER_PROVIDER', 'IOS_DEVICE');

-- CreateEnum
CREATE TYPE "ApiAuthorityMode" AS ENUM ('OAUTH2', 'DEVICE_PERMISSION');

-- CreateEnum
CREATE TYPE "ApiDisableReasonCode" AS ENUM ('SECURITY_INCIDENT', 'PROVIDER_OUTAGE', 'ABUSE', 'USER_REQUEST', 'COMPLIANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "DangerLevel" AS ENUM ('READ', 'WRITE', 'UPDATE', 'DELETE');

-- CreateEnum
CREATE TYPE "UserApiConnectionStatus" AS ENUM ('ACTIVE', 'NEEDS_REAUTH', 'REVOKED', 'ERROR');

-- CreateEnum
CREATE TYPE "DevicePermissionStatus" AS ENUM ('UNKNOWN', 'GRANTED', 'DENIED');

-- CreateEnum
CREATE TYPE "UserApiConnectionEventType" AS ENUM ('CONNECTED', 'REAUTHORIZED', 'REFRESH_SUCCEEDED', 'REFRESH_FAILED', 'REVOKED', 'DISABLED', 'MANUALLY_DISCONNECTED');

-- CreateEnum
CREATE TYPE "ApprovalMode" AS ENUM ('AUTO', 'MANUAL', 'BLOCK');

-- CreateEnum
CREATE TYPE "ProxiedRequestResult" AS ENUM ('PENDING', 'SUCCESS', 'USER_DECLINED', 'NO_PERMISSION', 'BLOCKED', 'EXPIRED', 'UPSTREAM_ERROR', 'TIMEOUT');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'DENIED', 'EXPIRED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "access_frozen_at" TIMESTAMP(3),
    "access_freeze_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_identities" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "auth_service" "AuthService" NOT NULL,
    "subject" TEXT NOT NULL,
    "email" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_identities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_devices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "install_id" TEXT NOT NULL,
    "platform" "DevicePlatform" NOT NULL,
    "name" TEXT,
    "os_version" TEXT,
    "app_version" TEXT,
    "build_number" TEXT,
    "push_provider" "PushProvider",
    "push_token" TEXT,
    "push_token_updated_at" TIMESTAMP(3),
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "user_device_id" UUID NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "refresh_token_family_id" TEXT NOT NULL,
    "current_access_jti" TEXT,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "refresh_expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "revoke_reason" TEXT,
    "last_used_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "apis" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "oauth_config" JSONB,
    "icon_url" TEXT,
    "default_execution_location" "ApiExecutionLocation" NOT NULL DEFAULT 'SERVER_PROVIDER',
    "default_authority_mode" "ApiAuthorityMode" NOT NULL DEFAULT 'OAUTH2',
    "disabled_at" TIMESTAMP(3),
    "disabled_reason_code" "ApiDisableReasonCode",
    "disabled_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "apis_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_endpoints" (
    "id" UUID NOT NULL,
    "api_id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path_pattern" TEXT NOT NULL,
    "danger_level" "DangerLevel" NOT NULL,
    "description" TEXT,
    "default_approval_mode" "ApprovalMode" NOT NULL DEFAULT 'AUTO',
    "valid_approval_modes" "ApprovalMode"[] DEFAULT ARRAY['AUTO', 'MANUAL', 'BLOCK']::"ApprovalMode"[],
    "execution_location" "ApiExecutionLocation",
    "authority_mode" "ApiAuthorityMode",
    "disabled_at" TIMESTAMP(3),
    "disabled_reason_code" "ApiDisableReasonCode",
    "disabled_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_endpoints_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_api_connections" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "api_id" UUID NOT NULL,
    "external_account_ref" TEXT,
    "encrypted_access_token" BYTEA NOT NULL,
    "access_token_iv" BYTEA NOT NULL,
    "access_token_expires_at" TIMESTAMP(3),
    "encrypted_refresh_token" BYTEA,
    "refresh_token_iv" BYTEA,
    "refresh_token_expires_at" TIMESTAMP(3),
    "credential_version" INTEGER NOT NULL DEFAULT 1,
    "scopes" TEXT[],
    "user_context" TEXT,
    "status" "UserApiConnectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_refreshed_at" TIMESTAMP(3),
    "refresh_fail_count" INTEGER NOT NULL DEFAULT 0,
    "last_refresh_error" TEXT,
    "disabled_at" TIMESTAMP(3),
    "disabled_reason_code" "ApiDisableReasonCode",
    "disabled_reason" TEXT,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_api_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_api_connection_device_states" (
    "id" UUID NOT NULL,
    "user_api_connection_id" UUID NOT NULL,
    "user_device_id" UUID NOT NULL,
    "permission_status" "DevicePermissionStatus" NOT NULL DEFAULT 'UNKNOWN',
    "can_background_execute" BOOLEAN NOT NULL DEFAULT false,
    "granted_at" TIMESTAMP(3),
    "last_checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "details" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_api_connection_device_states_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_api_connection_events" (
    "id" UUID NOT NULL,
    "user_api_connection_id" UUID NOT NULL,
    "event_type" "UserApiConnectionEventType" NOT NULL,
    "message" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_api_connection_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "platform" TEXT,
    "expires_at" TIMESTAMP(3),
    "last_used_at" TIMESTAMP(3),
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_permissions" (
    "id" UUID NOT NULL,
    "agent_token_id" UUID NOT NULL,
    "endpoint_id" UUID NOT NULL,
    "approval_mode" "ApprovalMode" NOT NULL,
    "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "agent_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proxied_requests" (
    "id" UUID NOT NULL,
    "agent_token_id" UUID NOT NULL,
    "user_api_connection_id" UUID NOT NULL,
    "endpoint_id" UUID,
    "method" TEXT NOT NULL,
    "request_url" TEXT NOT NULL,
    "request_body" JSONB,
    "response_body" JSONB,
    "thread_id" TEXT,
    "thread_type" TEXT,
    "result" "ProxiedRequestResult" NOT NULL,
    "result_reason" TEXT,
    "duration_ms" INTEGER,
    "auto_execution_target_user_device_id" UUID,
    "approved_by_session_id" UUID,
    "executed_by_session_id" UUID,
    "api_connection_credential_version_used" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proxied_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" UUID NOT NULL,
    "proxied_request_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "action_summary" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "responded_at" TIMESTAMP(3),
    "responded_by_session_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "approval_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "auth_identities_user_id_idx" ON "auth_identities"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_identities_auth_service_subject_key" ON "auth_identities"("auth_service", "subject");

-- CreateIndex
CREATE INDEX "user_devices_user_id_idx" ON "user_devices"("user_id");

-- CreateIndex
CREATE INDEX "user_devices_user_id_last_seen_at_idx" ON "user_devices"("user_id", "last_seen_at");

-- CreateIndex
CREATE UNIQUE INDEX "user_devices_user_id_install_id_key" ON "user_devices"("user_id", "install_id");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_user_device_id_idx" ON "auth_sessions"("user_device_id");

-- CreateIndex
CREATE INDEX "auth_sessions_refresh_token_family_id_idx" ON "auth_sessions"("refresh_token_family_id");

-- CreateIndex
CREATE INDEX "auth_sessions_revoked_at_idx" ON "auth_sessions"("revoked_at");

-- CreateIndex
CREATE UNIQUE INDEX "apis_slug_key" ON "apis"("slug");

-- CreateIndex
CREATE INDEX "api_endpoints_api_id_idx" ON "api_endpoints"("api_id");

-- CreateIndex
CREATE UNIQUE INDEX "api_endpoints_api_id_slug_key" ON "api_endpoints"("api_id", "slug");

-- CreateIndex
CREATE INDEX "user_api_connections_user_id_idx" ON "user_api_connections"("user_id");

-- CreateIndex
CREATE INDEX "user_api_connections_api_id_idx" ON "user_api_connections"("api_id");

-- CreateIndex
CREATE INDEX "user_api_connections_status_idx" ON "user_api_connections"("status");

-- CreateIndex
CREATE UNIQUE INDEX "user_api_connections_user_id_api_id_key" ON "user_api_connections"("user_id", "api_id");

-- CreateIndex
CREATE INDEX "user_api_connection_device_states_user_device_id_idx" ON "user_api_connection_device_states"("user_device_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_api_connection_device_states_user_api_connection_id_us_key" ON "user_api_connection_device_states"("user_api_connection_id", "user_device_id");

-- CreateIndex
CREATE INDEX "user_api_connection_events_user_api_connection_id_created_a_idx" ON "user_api_connection_events"("user_api_connection_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_tokens_token_key" ON "agent_tokens"("token");

-- CreateIndex
CREATE INDEX "agent_tokens_token_idx" ON "agent_tokens"("token");

-- CreateIndex
CREATE INDEX "agent_tokens_user_id_idx" ON "agent_tokens"("user_id");

-- CreateIndex
CREATE INDEX "agent_permissions_agent_token_id_idx" ON "agent_permissions"("agent_token_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_permissions_agent_token_id_endpoint_id_key" ON "agent_permissions"("agent_token_id", "endpoint_id");

-- CreateIndex
CREATE INDEX "proxied_requests_agent_token_id_idx" ON "proxied_requests"("agent_token_id");

-- CreateIndex
CREATE INDEX "proxied_requests_user_api_connection_id_idx" ON "proxied_requests"("user_api_connection_id");

-- CreateIndex
CREATE INDEX "proxied_requests_endpoint_id_idx" ON "proxied_requests"("endpoint_id");

-- CreateIndex
CREATE INDEX "proxied_requests_created_at_idx" ON "proxied_requests"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "approval_requests_proxied_request_id_key" ON "approval_requests"("proxied_request_id");

-- CreateIndex
CREATE INDEX "approval_requests_user_id_status_idx" ON "approval_requests"("user_id", "status");

-- CreateIndex
CREATE INDEX "approval_requests_responded_by_session_id_idx" ON "approval_requests"("responded_by_session_id");

-- AddForeignKey
ALTER TABLE "auth_identities" ADD CONSTRAINT "auth_identities_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_devices" ADD CONSTRAINT "user_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_device_id_fkey" FOREIGN KEY ("user_device_id") REFERENCES "user_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_endpoints" ADD CONSTRAINT "api_endpoints_api_id_fkey" FOREIGN KEY ("api_id") REFERENCES "apis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connections" ADD CONSTRAINT "user_api_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connections" ADD CONSTRAINT "user_api_connections_api_id_fkey" FOREIGN KEY ("api_id") REFERENCES "apis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connection_device_states" ADD CONSTRAINT "user_api_connection_device_states_user_api_connection_id_fkey" FOREIGN KEY ("user_api_connection_id") REFERENCES "user_api_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connection_device_states" ADD CONSTRAINT "user_api_connection_device_states_user_device_id_fkey" FOREIGN KEY ("user_device_id") REFERENCES "user_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connection_events" ADD CONSTRAINT "user_api_connection_events_user_api_connection_id_fkey" FOREIGN KEY ("user_api_connection_id") REFERENCES "user_api_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_tokens" ADD CONSTRAINT "agent_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_permissions" ADD CONSTRAINT "agent_permissions_agent_token_id_fkey" FOREIGN KEY ("agent_token_id") REFERENCES "agent_tokens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_permissions" ADD CONSTRAINT "agent_permissions_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "api_endpoints"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxied_requests" ADD CONSTRAINT "proxied_requests_agent_token_id_fkey" FOREIGN KEY ("agent_token_id") REFERENCES "agent_tokens"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxied_requests" ADD CONSTRAINT "proxied_requests_user_api_connection_id_fkey" FOREIGN KEY ("user_api_connection_id") REFERENCES "user_api_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxied_requests" ADD CONSTRAINT "proxied_requests_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "api_endpoints"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxied_requests" ADD CONSTRAINT "proxied_requests_auto_execution_target_user_device_id_fkey" FOREIGN KEY ("auto_execution_target_user_device_id") REFERENCES "user_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxied_requests" ADD CONSTRAINT "proxied_requests_approved_by_session_id_fkey" FOREIGN KEY ("approved_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proxied_requests" ADD CONSTRAINT "proxied_requests_executed_by_session_id_fkey" FOREIGN KEY ("executed_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_proxied_request_id_fkey" FOREIGN KEY ("proxied_request_id") REFERENCES "proxied_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_responded_by_session_id_fkey" FOREIGN KEY ("responded_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

