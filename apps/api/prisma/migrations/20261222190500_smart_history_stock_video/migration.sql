-- Safe additive migration for Smart English History Crawler, Viral Topic-Affinity Publishing, and Stock Video Story Engine
BEGIN;

ALTER TABLE "ztteam_pages"
  ADD COLUMN IF NOT EXISTS "stock_card_theme" TEXT NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS "stock_banner_style" TEXT NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS "smart_topic_mode" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "viral_view_threshold" INTEGER NOT NULL DEFAULT 1000,
  ADD COLUMN IF NOT EXISTS "viral_topic_era" TEXT,
  ADD COLUMN IF NOT EXISTS "viral_topic_subtopic" TEXT,
  ADD COLUMN IF NOT EXISTS "viral_topic_tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "viral_source_post_id" TEXT,
  ADD COLUMN IF NOT EXISTS "viral_detected_at" TIMESTAMP(3);

ALTER TABLE "ztteam_images"
  ADD COLUMN IF NOT EXISTS "topic_era" TEXT,
  ADD COLUMN IF NOT EXISTS "topic_subtopic" TEXT,
  ADD COLUMN IF NOT EXISTS "topic_tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

CREATE INDEX IF NOT EXISTS "ztteam_images_topic_era_idx" ON "ztteam_images" ("topic_era");
CREATE INDEX IF NOT EXISTS "ztteam_pages_viral_topic_era_idx" ON "ztteam_pages" ("viral_topic_era");

COMMIT;
