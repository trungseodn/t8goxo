import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { ZTTEAM_VIDEO_LINK_VIEW_THRESHOLD } from '../common/ztteam_video_link.util';
import {
  ztteam_formatTopicLabel,
  ztteam_inferTopicHeuristic,
  ztteam_normalizeTopicMeta,
} from '../common/ztteam_history_topic.util';
import { ZTTeamFacebookService } from '../facebook/facebook.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ZTTeamLinkViewTrackerCron {
  private readonly logger = new Logger(ZTTeamLinkViewTrackerCron.name);
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly facebookService: ZTTeamFacebookService,
  ) {}

  /**
   * ZTTeam Smart Viral Topic Detector:
   * Khi 1 bài đăng trên Page đạt ngưỡng viral (>= viral_view_threshold hoặc >= 500 views & >= 2.5x trung bình 10 bài gần nhất),
   * tự động nhận diện chủ đề lịch sử đang được Facebook đề xuất và lưu vào profile của Fanpage
   * để Crawler & Publisher ưu tiên đẩy thêm các bài History cùng chủ đề cho Page đó.
   */
  private async ztteam_evaluateViralTopicForPost(page: any, item: any, isImage: boolean, views: number) {
    if (!page || page.smart_topic_mode === false || views < 500) return;

    const threshold = Math.max(200, Number(page.viral_view_threshold || 1000));
    let isViral = views >= threshold;

    if (!isViral) {
      const recentPosts = await this.prisma.ztteam_images.findMany({
        where: {
          page_id: page.id,
          is_posted: true,
          id: { not: item.id },
          current_views: { gt: 0 },
        },
        orderBy: { posted_at: 'desc' },
        take: 10,
        select: { current_views: true },
      });
      if (recentPosts.length >= 3) {
        const avgViews = recentPosts.reduce((sum, p) => sum + (p.current_views || 0), 0) / recentPosts.length;
        if (avgViews > 0 && views >= Math.max(500, avgViews * 2.5)) {
          isViral = true;
        }
      }
    }

    if (!isViral) return;

    const topic = isImage && item.topic_era
      ? ztteam_normalizeTopicMeta({
          era: item.topic_era,
          subtopic: item.topic_subtopic,
          tags: Array.isArray(item.topic_tags) ? item.topic_tags : [],
        })
      : ztteam_inferTopicHeuristic(item.wp_post_title || '', item.ai_caption || '');

    if (isImage && !item.topic_era) {
      await this.prisma.ztteam_images.update({
        where: { id: item.id },
        data: {
          topic_era: topic.era,
          topic_subtopic: topic.subtopic,
          topic_tags: topic.tags,
        },
      }).catch(() => {});
    }

    // Nếu Page đang bám 1 bài viral khác mới hơn trong vòng 24h có lượt xem cao hơn nhiều thì giữ nguyên bài mạnh hơn
    if (
      page.viral_source_post_id &&
      page.viral_source_post_id !== item.id &&
      page.viral_detected_at &&
      Date.now() - new Date(page.viral_detected_at).getTime() < 24 * 3600_000
    ) {
      const currentLeader = await this.prisma.ztteam_images.findUnique({
        where: { id: page.viral_source_post_id },
        select: { current_views: true },
      }).catch(() => null);
      if (currentLeader && currentLeader.current_views > views * 1.25) {
        return;
      }
    }

    await this.prisma.ztteam_pages.update({
      where: { id: page.id },
      data: {
        viral_topic_era: topic.era,
        viral_topic_subtopic: topic.subtopic,
        viral_topic_tags: topic.tags,
        viral_source_post_id: item.id,
        viral_detected_at: new Date(),
      },
    }).catch(() => {});

    this.logger.log(
      `[Viral Topic Detector] Page "${page.name}" đang được đề xuất chủ đề ${ztteam_formatTopicLabel(topic.era, topic.subtopic)} ` +
      `(${views} views từ "${(item.wp_post_title || '').substring(0, 60)}").`,
    );
  }

  @Cron(CronExpression.EVERY_5_MINUTES)
  async ztteam_handleCron() {
    if (process.env.ENABLE_AUTO_CRON === 'false' || this.isRunning) return;
    this.isRunning = true;

    try {
      const MAX_INJECTIONS_PER_RUN = 10;
      const getThreshold = (p: any) =>
        Number(p?.link_view_threshold) > 0 ? Number(p.link_view_threshold) : ZTTEAM_VIDEO_LINK_VIEW_THRESHOLD;

      const pageInclude = { include: { fb_account: true } } as const;
      let attempts = 0;
      let hitRateLimit = false;

      /**
       * PASS 0 (Ưu tiên cao nhất): Gắn link ngay cho các bài đã đạt ngưỡng view (>= link_view_threshold)
       * nhưng chưa gắn link (VD: vừa khắc phục lỗi #12 hoặc vừa bùng view), sắp xếp view cao nhất trước.
       */
      const readyBaseWhere = {
        is_posted: true,
        link_injected: false,
        fb_post_id: { not: null },
        wp_post_url: { not: null },
        current_views: { gte: 100 },
        page: { is_active: true, link_mode: { not: 'disabled' } },
      };
      const [readyReels, readyImages] = await Promise.all([
        this.prisma.ztteam_reels.findMany({
          where: readyBaseWhere,
          include: { page: pageInclude },
          orderBy: [{ current_views: 'desc' }, { posted_at: 'desc' }],
          take: 25,
        }),
        this.prisma.ztteam_images.findMany({
          where: readyBaseWhere,
          include: { page: pageInclude },
          orderBy: [{ current_views: 'desc' }, { posted_at: 'desc' }],
          take: 25,
        }),
      ]);

      const readyCandidates = [
        ...readyReels.map((item) => ({ item, isImage: false })),
        ...readyImages.map((item) => ({ item, isImage: true })),
      ].sort((a, b) => (b.item.current_views || 0) - (a.item.current_views || 0));

      for (const { item, isImage } of readyCandidates) {
        if (attempts >= MAX_INJECTIONS_PER_RUN || hitRateLimit) break;
        const { page, fb_post_id: postId, wp_post_url: articleUrl } = item;
        if (!page?.page_token_encrypted || !postId || !articleUrl) continue;
        const threshold = getThreshold(page);
        if ((item.current_views || 0) < threshold) continue;

        const videoId = item.fb_video_id || undefined;
        const configuredPlacement = page.link_target_placement;
        const placement = configuredPlacement === 'caption' || configuredPlacement === 'both'
          ? configuredPlacement
          : 'comment';

        try {
          const result = await this.facebookService.ztteam_injectLinkToPost({
            page,
            postId,
            videoId,
            wpPostUrl: articleUrl,
            placement,
            currentCaption: item.ai_caption || item.wp_post_title,
            utmSource: isImage ? 'image_viral' : 'reel_viral',
          });
          attempts++;
          if (result.success) {
            const actualPlacement = result.commentSuccess && result.captionSuccess
              ? 'both'
              : result.commentSuccess ? 'comment' : 'caption';
            const updateModel = isImage ? this.prisma.ztteam_images : this.prisma.ztteam_reels;
            await (updateModel as any).updateMany({
              where: { id: item.id, link_injected: false },
              data: { link_injected: true, link_injected_at: new Date(), link_injected_type: actualPlacement },
            });
            this.logger.log(`[Priority Link] Đã gắn link cho bài ${videoId || postId} (${item.current_views} views) trên "${page.name}"`);
          }
          if (result.isRateLimit) {
            hitRateLimit = true;
            break;
          }
          if (attempts < MAX_INJECTIONS_PER_RUN) {
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        } catch (error: any) {
          const graphError = error.response?.data?.error;
          this.logger.warn(`[Priority Link] Lỗi gắn link cho bài ${videoId || postId}: ${graphError?.message || error.message}`);
          if ([4, 17, 32, 368, 613].includes(graphError?.code)) {
            hitRateLimit = true;
            break;
          }
        }
      }

      /**
       * PASS 1: Quét cập nhật lượt xem các Reel/Video đăng trong 14 ngày gần nhất chưa gắn link
       * (chỉ quét các bài có fb_video_id thật để không gọi nhầm video_insights lên photo post gây lỗi #100).
       */
      if (!hitRateLimit) {
        const cutoff = new Date(Date.now() - 4 * 60_000);
        const recentWindow = new Date(Date.now() - 14 * 24 * 3600_000);
        const pending = {
          is_posted: true,
          link_injected: false,
          fb_post_id: { not: null },
          wp_post_url: { not: null },
          posted_at: { gte: recentWindow },
          page: { is_active: true, link_mode: { not: 'disabled' } },
          OR: [{ last_view_checked_at: null }, { last_view_checked_at: { lte: cutoff } }],
        };
        const orderBy = [
          { last_view_checked_at: { sort: 'asc', nulls: 'first' } },
          { posted_at: 'desc' },
          { id: 'asc' },
        ] satisfies Prisma.ztteam_reelsOrderByWithRelationInput[];

        const [reels, images] = await Promise.all([
          this.prisma.ztteam_reels.findMany({
            where: pending, include: { page: pageInclude }, orderBy, take: 20,
          }),
          this.prisma.ztteam_images.findMany({
            where: {
              AND: [pending, { fb_video_id: { not: null } }],
            },
            include: { page: pageInclude }, orderBy, take: 40,
          }),
        ]);

        const candidates = [
          ...reels.map((item) => ({ item, isImage: false })),
          ...images.map((item) => ({ item, isImage: true })),
        ].sort((a, b) =>
          (a.item.last_view_checked_at?.getTime() ?? 0) - (b.item.last_view_checked_at?.getTime() ?? 0)
        );

        for (const { item, isImage } of candidates) {
          const { page, fb_post_id: postId, wp_post_url: articleUrl } = item;
          if (!page?.page_token_encrypted || !postId || !articleUrl) continue;
          if (isImage && !item.fb_video_id) continue;

          const update = (args: Prisma.ztteam_imagesUpdateManyArgs & Prisma.ztteam_reelsUpdateManyArgs) =>
            isImage ? this.prisma.ztteam_images.updateMany(args) : this.prisma.ztteam_reels.updateMany(args);
          const checkedAt = new Date();
          const claim = await update({
            where: { id: item.id, last_view_checked_at: item.last_view_checked_at, AND: [pending] },
            data: { last_view_checked_at: checkedAt },
          });
          if (!claim.count) continue;

          const videoId = item.fb_video_id ?? postId.replace(/^[^_]+_/, '');
          try {
            const views = await this.facebookService.ztteam_getVideoViews(videoId, page.page_token_encrypted);
            if (views === null) continue;

            const where = { id: item.id, last_view_checked_at: checkedAt };
            await update({ where, data: { current_views: views } });
            await this.ztteam_evaluateViralTopicForPost(page, item, isImage, views);

            const threshold = getThreshold(page);
            if (views < threshold || attempts >= MAX_INJECTIONS_PER_RUN) continue;

            const configuredPlacement = page.link_target_placement;
            const placement = configuredPlacement === 'caption' || configuredPlacement === 'both'
              ? configuredPlacement
              : 'comment';
            const result = await this.facebookService.ztteam_injectLinkToPost({
              page,
              postId,
              videoId,
              wpPostUrl: articleUrl,
              placement,
              currentCaption: item.ai_caption || item.wp_post_title,
              utmSource: isImage ? 'image_viral' : 'reel_viral',
            });
            attempts++;
            if (result.success) {
              const actualPlacement = result.commentSuccess && result.captionSuccess
                ? 'both'
                : result.commentSuccess ? 'comment' : 'caption';
              await update({
                where,
                data: { link_injected: true, link_injected_at: new Date(), link_injected_type: actualPlacement },
              });
              this.logger.log(`Đã gắn link cho video ${videoId} sau ${views} lượt xem trên "${page.name}"`);
            }
            if (result.isRateLimit) {
              hitRateLimit = true;
              break;
            }
            if (attempts < MAX_INJECTIONS_PER_RUN) {
              await new Promise((resolve) => setTimeout(resolve, 2000));
            }
          } catch (error: any) {
            const graphError = error.response?.data?.error;
            this.logger.warn(`Không thể kiểm tra hoặc gắn link cho video ${videoId}: ${graphError?.message || error.message}`);
            if ([4, 17, 32, 368, 613].includes(graphError?.code)) {
              hitRateLimit = true;
              break;
            }
          }
        }
      }

      /**
       * PASS 2 (Smart Topic Wave Pass 72h):
       * Quét bổ sung các video đã đăng trong 72h gần nhất (kể cả bài đã gắn link hoặc Page tắt link_mode)
       * để không bỏ sót bất kỳ bài nào đang bùng nổ đề xuất trên Facebook.
       */
      if (!hitRateLimit) {
        const viralWindowCutoff = new Date(Date.now() - 72 * 3600_000);
        const viralCheckCutoff = new Date(Date.now() - 20 * 60_000);
        const recentVideos = await this.prisma.ztteam_images.findMany({
          where: {
            is_posted: true,
            posted_at: { gte: viralWindowCutoff },
            fb_post_id: { not: null },
            fb_video_id: { not: null },
            page: { is_active: true, smart_topic_mode: true },
            AND: [{ OR: [{ last_view_checked_at: null }, { last_view_checked_at: { lte: viralCheckCutoff } }] }],
          },
          include: { page: true },
          orderBy: [{ last_view_checked_at: { sort: 'asc', nulls: 'first' } }, { posted_at: 'desc' }],
          take: 15,
        });

        for (const item of recentVideos) {
          if (!item.page?.page_token_encrypted || !item.fb_video_id) continue;
          const videoId = item.fb_video_id;
          try {
            const views = await this.facebookService.ztteam_getVideoViews(videoId, item.page.page_token_encrypted);
            await this.prisma.ztteam_images.update({
              where: { id: item.id },
              data: {
                last_view_checked_at: new Date(),
                ...(views !== null ? { current_views: views } : {}),
              },
            }).catch(() => {});

            if (views !== null) {
              await this.ztteam_evaluateViralTopicForPost(item.page, item, true, views);
            }
          } catch (error: any) {
            const graphError = error.response?.data?.error;
            if ([4, 17, 32, 368, 613].includes(graphError?.code)) break;
          }
        }
      }
    } catch (error: any) {
      this.logger.error(`Lỗi theo dõi lượt xem: ${error.message}`);
    } finally {
      this.isRunning = false;
    }
  }
}
