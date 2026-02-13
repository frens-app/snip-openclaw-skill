-- CreateEnum
CREATE TYPE "ApiExecutionMode" AS ENUM ('SERVER_PROVIDER', 'IOS_DEVICE');

-- CreateEnum
CREATE TYPE "ApiAuthorityMode" AS ENUM ('OAUTH2', 'DEVICE_PERMISSION');

-- AlterTable
ALTER TABLE "api_endpoints" ADD COLUMN     "authority_mode" "ApiAuthorityMode",
ADD COLUMN     "execution_mode" "ApiExecutionMode";

-- AlterTable
ALTER TABLE "apis" ADD COLUMN     "default_authority_mode" "ApiAuthorityMode" NOT NULL DEFAULT 'OAUTH2',
ADD COLUMN     "default_execution_mode" "ApiExecutionMode" NOT NULL DEFAULT 'SERVER_PROVIDER';
