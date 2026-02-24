-- Add coarse notification permission status tracking per device.
CREATE TYPE "NotificationPermissionStatus" AS ENUM ('UNKNOWN', 'ENABLED', 'DISABLED');

ALTER TABLE "user_devices"
  ADD COLUMN "notification_permission_status" "NotificationPermissionStatus" NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "notification_permission_checked_at" TIMESTAMP(3);
