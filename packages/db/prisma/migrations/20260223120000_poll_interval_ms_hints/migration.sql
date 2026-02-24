ALTER TABLE "apis"
  ADD COLUMN "default_auto_poll_interval_ms" INTEGER NOT NULL DEFAULT 1000;

ALTER TABLE "api_endpoints"
  ADD COLUMN "auto_poll_interval_ms" INTEGER;

ALTER TABLE "proxied_requests"
  ADD COLUMN "pending_poll_interval_ms" INTEGER NOT NULL DEFAULT 1000;
