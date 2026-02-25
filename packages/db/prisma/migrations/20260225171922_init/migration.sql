-- CreateEnum
CREATE TYPE "AuthService" AS ENUM ('GOOGLE', 'APPLE');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('IOS', 'ANDROID', 'MACOS', 'WEB');

-- CreateEnum
CREATE TYPE "PushProvider" AS ENUM ('APNS');

-- CreateEnum
CREATE TYPE "NotificationPermissionStatus" AS ENUM ('UNKNOWN', 'ENABLED', 'DISABLED');

-- CreateEnum
CREATE TYPE "ApiExecutionLocation" AS ENUM ('SERVER_PROVIDER', 'IOS_DEVICE');

-- CreateEnum
CREATE TYPE "ApiAuthorityMode" AS ENUM ('OAUTH2', 'DEVICE_PERMISSION');

-- CreateEnum
CREATE TYPE "ApiDisableReasonCode" AS ENUM ('SECURITY_INCIDENT', 'PROVIDER_OUTAGE', 'ABUSE', 'USER_REQUEST', 'COMPLIANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "ApiOperationType" AS ENUM ('READ', 'WRITE', 'UPDATE', 'DELETE');

-- CreateEnum
CREATE TYPE "UserApiConnectionStatus" AS ENUM ('ACTIVE', 'NEEDS_REAUTH', 'REVOKED', 'ERROR');

-- CreateEnum
CREATE TYPE "DevicePermissionStatus" AS ENUM ('UNKNOWN', 'GRANTED', 'DENIED');

-- CreateEnum
CREATE TYPE "UserApiConnectionEventType" AS ENUM ('CONNECTED', 'REAUTHORIZED', 'REFRESH_SUCCEEDED', 'REFRESH_FAILED', 'REVOKED', 'DISABLED', 'MANUALLY_DISCONNECTED');

-- CreateEnum
CREATE TYPE "AgentPlatform" AS ENUM ('CLAUDE_CODE', 'OPENAI_CODEX', 'OPENCLAW', 'OTHER');

-- CreateEnum
CREATE TYPE "AgentAuthMethod" AS ENUM ('BEARER_TOKEN', 'OAUTH2');

-- CreateEnum
CREATE TYPE "ApprovalMode" AS ENUM ('AUTO', 'MANUAL', 'BLOCK');

-- CreateEnum
CREATE TYPE "OperationRequestResult" AS ENUM ('PENDING_USER_APPROVAL', 'PENDING_EXECUTION', 'SUCCESS', 'USER_DECLINED', 'NO_PERMISSION', 'BLOCKED', 'RATE_LIMITED', 'EXPIRED', 'UNSUPPORTED_OPERATION', 'UPSTREAM_ERROR', 'TIMEOUT');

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
    "notification_permission_status" "NotificationPermissionStatus" NOT NULL DEFAULT 'UNKNOWN',
    "notification_permission_checked_at" TIMESTAMP(3),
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
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "base_url" TEXT NOT NULL,
    "oauth_config" JSONB,
    "icon_url" TEXT,
    "default_execution_location" "ApiExecutionLocation" NOT NULL DEFAULT 'SERVER_PROVIDER',
    "default_authority_mode" "ApiAuthorityMode" NOT NULL DEFAULT 'OAUTH2',
    "default_auto_poll_interval_ms" INTEGER NOT NULL DEFAULT 1000,
    "disabled_at" TIMESTAMP(3),
    "disabled_reason_code" "ApiDisableReasonCode",
    "disabled_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "apis_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "api_operations" (
    "key" TEXT NOT NULL,
    "api_slug" TEXT NOT NULL,
    "operation_type" "ApiOperationType" NOT NULL,
    "description" TEXT,
    "display_name" TEXT,
    "http_method" TEXT,
    "path_pattern" TEXT,
    "default_approval_mode" "ApprovalMode" NOT NULL DEFAULT 'AUTO',
    "valid_approval_modes" "ApprovalMode"[] DEFAULT ARRAY['AUTO', 'MANUAL', 'BLOCK']::"ApprovalMode"[],
    "execution_location" "ApiExecutionLocation",
    "authority_mode" "ApiAuthorityMode",
    "auto_poll_interval_ms" INTEGER,
    "disabled_at" TIMESTAMP(3),
    "disabled_reason_code" "ApiDisableReasonCode",
    "disabled_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "api_operations_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "user_api_connections" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "api_slug" TEXT NOT NULL,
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
CREATE TABLE "agent_clients" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "platform" "AgentPlatform" NOT NULL DEFAULT 'OTHER',
    "oauth_client_id" TEXT,
    "oauth_client_meta" JSONB,
    "max_requests_per_hour" INTEGER NOT NULL DEFAULT 120,
    "last_used_at" TIMESTAMP(3),
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_client_credentials" (
    "id" UUID NOT NULL,
    "agent_client_id" UUID NOT NULL,
    "auth_method" "AgentAuthMethod" NOT NULL,
    "bearer_token_hash" TEXT,
    "bearer_token_prefix" TEXT,
    "oauth_access_token_hash" TEXT,
    "oauth_access_token_expires_at" TIMESTAMP(3),
    "oauth_refresh_token_encrypted" BYTEA,
    "oauth_refresh_token_iv" BYTEA,
    "oauth_refresh_token_expires_at" TIMESTAMP(3),
    "oauth_scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "expires_at" TIMESTAMP(3),
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "revoked_at" TIMESTAMP(3),
    "revoke_reason" TEXT,
    "last_used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "agent_client_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_permissions" (
    "id" UUID NOT NULL,
    "agent_client_id" UUID NOT NULL,
    "operation_key" TEXT NOT NULL,
    "approval_mode" "ApprovalMode" NOT NULL,
    "granted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "agent_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operation_requests" (
    "id" UUID NOT NULL,
    "agent_client_id" UUID NOT NULL,
    "user_api_connection_id" UUID NOT NULL,
    "operation_key" TEXT,
    "http_method" TEXT,
    "request_url" TEXT,
    "request_body" JSONB,
    "response_body" JSONB,
    "thread_id" TEXT,
    "thread_type" TEXT,
    "result" "OperationRequestResult" NOT NULL,
    "result_reason" TEXT,
    "duration_ms" INTEGER,
    "pending_poll_interval_ms" INTEGER NOT NULL DEFAULT 1000,
    "auto_execution_target_user_device_id" UUID,
    "approved_by_session_id" UUID,
    "executed_by_session_id" UUID,
    "api_connection_credential_version_used" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "operation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" UUID NOT NULL,
    "operation_request_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "action_summary" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "responded_at" TIMESTAMP(3),
    "responded_by_session_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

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
CREATE INDEX "api_operations_api_slug_idx" ON "api_operations"("api_slug");

-- CreateIndex
CREATE INDEX "user_api_connections_user_id_idx" ON "user_api_connections"("user_id");

-- CreateIndex
CREATE INDEX "user_api_connections_api_slug_idx" ON "user_api_connections"("api_slug");

-- CreateIndex
CREATE INDEX "user_api_connections_status_idx" ON "user_api_connections"("status");

-- CreateIndex
CREATE UNIQUE INDEX "user_api_connections_user_id_api_slug_key" ON "user_api_connections"("user_id", "api_slug");

-- CreateIndex
CREATE INDEX "user_api_connection_device_states_user_device_id_idx" ON "user_api_connection_device_states"("user_device_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_api_connection_device_states_user_api_connection_id_us_key" ON "user_api_connection_device_states"("user_api_connection_id", "user_device_id");

-- CreateIndex
CREATE INDEX "user_api_connection_events_user_api_connection_id_created_a_idx" ON "user_api_connection_events"("user_api_connection_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "agent_clients_oauth_client_id_key" ON "agent_clients"("oauth_client_id");

-- CreateIndex
CREATE INDEX "agent_clients_user_id_idx" ON "agent_clients"("user_id");

-- CreateIndex
CREATE INDEX "agent_clients_oauth_client_id_idx" ON "agent_clients"("oauth_client_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_client_credentials_bearer_token_hash_key" ON "agent_client_credentials"("bearer_token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "agent_client_credentials_oauth_access_token_hash_key" ON "agent_client_credentials"("oauth_access_token_hash");

-- CreateIndex
CREATE INDEX "agent_client_credentials_agent_client_id_idx" ON "agent_client_credentials"("agent_client_id");

-- CreateIndex
CREATE INDEX "agent_client_credentials_bearer_token_prefix_idx" ON "agent_client_credentials"("bearer_token_prefix");

-- CreateIndex
CREATE INDEX "agent_permissions_agent_client_id_idx" ON "agent_permissions"("agent_client_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_permissions_agent_client_id_operation_key_key" ON "agent_permissions"("agent_client_id", "operation_key");

-- CreateIndex
CREATE INDEX "operation_requests_agent_client_id_idx" ON "operation_requests"("agent_client_id");

-- CreateIndex
CREATE INDEX "operation_requests_user_api_connection_id_idx" ON "operation_requests"("user_api_connection_id");

-- CreateIndex
CREATE INDEX "operation_requests_operation_key_idx" ON "operation_requests"("operation_key");

-- CreateIndex
CREATE INDEX "operation_requests_created_at_idx" ON "operation_requests"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "approval_requests_operation_request_id_key" ON "approval_requests"("operation_request_id");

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
ALTER TABLE "api_operations" ADD CONSTRAINT "api_operations_api_slug_fkey" FOREIGN KEY ("api_slug") REFERENCES "apis"("slug") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connections" ADD CONSTRAINT "user_api_connections_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connections" ADD CONSTRAINT "user_api_connections_api_slug_fkey" FOREIGN KEY ("api_slug") REFERENCES "apis"("slug") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connection_device_states" ADD CONSTRAINT "user_api_connection_device_states_user_api_connection_id_fkey" FOREIGN KEY ("user_api_connection_id") REFERENCES "user_api_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connection_device_states" ADD CONSTRAINT "user_api_connection_device_states_user_device_id_fkey" FOREIGN KEY ("user_device_id") REFERENCES "user_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_api_connection_events" ADD CONSTRAINT "user_api_connection_events_user_api_connection_id_fkey" FOREIGN KEY ("user_api_connection_id") REFERENCES "user_api_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_clients" ADD CONSTRAINT "agent_clients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_client_credentials" ADD CONSTRAINT "agent_client_credentials_agent_client_id_fkey" FOREIGN KEY ("agent_client_id") REFERENCES "agent_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_permissions" ADD CONSTRAINT "agent_permissions_agent_client_id_fkey" FOREIGN KEY ("agent_client_id") REFERENCES "agent_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agent_permissions" ADD CONSTRAINT "agent_permissions_operation_key_fkey" FOREIGN KEY ("operation_key") REFERENCES "api_operations"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_requests" ADD CONSTRAINT "operation_requests_agent_client_id_fkey" FOREIGN KEY ("agent_client_id") REFERENCES "agent_clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_requests" ADD CONSTRAINT "operation_requests_user_api_connection_id_fkey" FOREIGN KEY ("user_api_connection_id") REFERENCES "user_api_connections"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_requests" ADD CONSTRAINT "operation_requests_operation_key_fkey" FOREIGN KEY ("operation_key") REFERENCES "api_operations"("key") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_requests" ADD CONSTRAINT "operation_requests_auto_execution_target_user_device_id_fkey" FOREIGN KEY ("auto_execution_target_user_device_id") REFERENCES "user_devices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_requests" ADD CONSTRAINT "operation_requests_approved_by_session_id_fkey" FOREIGN KEY ("approved_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operation_requests" ADD CONSTRAINT "operation_requests_executed_by_session_id_fkey" FOREIGN KEY ("executed_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_operation_request_id_fkey" FOREIGN KEY ("operation_request_id") REFERENCES "operation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approval_requests" ADD CONSTRAINT "approval_requests_responded_by_session_id_fkey" FOREIGN KEY ("responded_by_session_id") REFERENCES "auth_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
