ALTER TYPE "ApiExecutionMode" RENAME TO "ApiExecutionLocation";

ALTER TABLE "apis"
RENAME COLUMN "default_execution_mode" TO "default_execution_location";

ALTER TABLE "api_endpoints"
RENAME COLUMN "execution_mode" TO "execution_location";
