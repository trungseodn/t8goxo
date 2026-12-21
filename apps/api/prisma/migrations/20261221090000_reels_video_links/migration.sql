BEGIN;

ALTER TABLE "ztteam_reels" ADD COLUMN IF NOT EXISTS "fb_video_id" TEXT;
ALTER TABLE "ztteam_images" ADD COLUMN IF NOT EXISTS "fb_video_id" TEXT;

ALTER TABLE "ztteam_pages"
  ALTER COLUMN "link_mode" SET DEFAULT 'view_threshold',
  ALTER COLUMN "link_view_threshold" SET DEFAULT 500,
  ALTER COLUMN "link_fallback_after_hours" SET DEFAULT 0;

UPDATE "ztteam_pages"
SET "link_mode" = 'view_threshold',
    "link_view_threshold" = 500,
    "link_fallback_after_hours" = 0,
    "add_link_to_caption" = false
WHERE "link_mode" <> 'disabled';

UPDATE "ztteam_reels"
SET "link_injected" = false, "link_injected_at" = NULL, "link_injected_type" = NULL
WHERE "link_injected_type" = 'skipped_expired';

UPDATE "ztteam_images"
SET "link_injected" = false, "link_injected_at" = NULL, "link_injected_type" = NULL
WHERE "link_injected_type" = 'skipped_expired';

COMMIT;
