-- CreateEnum
CREATE TYPE "AgentGrantStatus" AS ENUM ('PENDING', 'APPROVED', 'DENIED', 'EXPIRED');

-- CreateTable
CREATE TABLE "pending_agent_grants" (
    "id" UUID NOT NULL,
    "device_code_hash" TEXT NOT NULL,
    "user_code" TEXT NOT NULL,
    "status" "AgentGrantStatus" NOT NULL DEFAULT 'PENDING',
    "platform" "AgentPlatform" NOT NULL,
    "client_name" TEXT,
    "device_name" TEXT,
    "agent_name" TEXT,
    "user_id" UUID,
    "encrypted_bearer_token" TEXT,
    "agent_client_id" UUID,
    "agent_client_credential_id" UUID,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pending_agent_grants_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "pending_agent_grants_device_code_hash_key" ON "pending_agent_grants"("device_code_hash");

-- CreateIndex
CREATE UNIQUE INDEX "pending_agent_grants_user_code_key" ON "pending_agent_grants"("user_code");

-- CreateIndex
CREATE UNIQUE INDEX "pending_agent_grants_agent_client_id_key" ON "pending_agent_grants"("agent_client_id");

-- CreateIndex
CREATE UNIQUE INDEX "pending_agent_grants_agent_client_credential_id_key" ON "pending_agent_grants"("agent_client_credential_id");

-- CreateIndex
CREATE INDEX "pending_agent_grants_expires_at_idx" ON "pending_agent_grants"("expires_at");

-- CreateIndex
CREATE INDEX "pending_agent_grants_user_id_idx" ON "pending_agent_grants"("user_id");

-- AddForeignKey
ALTER TABLE "pending_agent_grants" ADD CONSTRAINT "pending_agent_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pending_agent_grants" ADD CONSTRAINT "pending_agent_grants_agent_client_id_fkey" FOREIGN KEY ("agent_client_id") REFERENCES "agent_clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pending_agent_grants" ADD CONSTRAINT "pending_agent_grants_agent_client_credential_id_fkey" FOREIGN KEY ("agent_client_credential_id") REFERENCES "agent_client_credentials"("id") ON DELETE SET NULL ON UPDATE CASCADE;
