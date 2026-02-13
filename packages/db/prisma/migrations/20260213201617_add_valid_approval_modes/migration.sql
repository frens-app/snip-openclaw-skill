-- AlterTable
ALTER TABLE "api_endpoints" ADD COLUMN     "valid_approval_modes" "ApprovalMode"[] DEFAULT ARRAY['AUTO', 'NOTIFY', 'BLOCK']::"ApprovalMode"[];

UPDATE "api_endpoints"
SET "valid_approval_modes" = ARRAY['AUTO', 'NOTIFY', 'BLOCK']::"ApprovalMode"[]
WHERE "valid_approval_modes" IS NULL;

ALTER TABLE "api_endpoints"
ALTER COLUMN "valid_approval_modes" SET NOT NULL;

ALTER TABLE "api_endpoints"
ADD CONSTRAINT "api_endpoints_default_approval_mode_in_valid_approval_modes"
CHECK ("default_approval_mode" = ANY("valid_approval_modes"));
