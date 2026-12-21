import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { ZTTEAM_VIDEO_LINK_VIEW_THRESHOLD } from '../common/ztteam_video_link.util';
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

  @Cron(CronExpression.EVERY_5_MINUTES)
  async ztteam_handleCron() {
    if (process.env.ENABLE_AUTO_CRON === 'false' || this.isRunning) return;
    this.isRunning = true;

    try {
      const cutoff = new Date(Date.now() - 4 * 60_000);
      const pending = {
        is_posted: true,
        link_injected: false,
        fb_post_id: { not: null },
        wp_post_url: { not: null },
        page: { is_active: true, link_mode: { not: 'disabled' } },
        OR: [{ last_view_checked_at: null }, { last_view_checked_at: { lte: cutoff } }],
      };
      const page = { include: { fb_account: true } } as const;
      const orderBy = [
        { last_view_checked_at: { sort: 'asc', nulls: 'first' } },
        { posted_at: 'desc' },
        { id: 'asc' },
      ] satisfies Prisma.ztteam_reelsOrderByWithRelationInput[];
      const [reels, images] = await Promise.all([
        this.prisma.ztteam_reels.findMany({
          where: pending, include: { page }, orderBy, take: 25,
        }),
        this.prisma.ztteam_images.findMany({
          where: {
            AND: [pending, { OR: [{ fb_video_id: { not: null } }, { video_url: { not: null } }] }],
          },
          include: { page }, orderBy, take: 25,
        }),
      ]);

      const candidates = [
        ...reels.map((item) => ({ item, isImage: false })),
        ...images.map((item) => ({ item, isImage: true })),
      ].sort((a, b) =>
        (a.item.last_view_checked_at?.getTime() ?? 0) - (b.item.last_view_checked_at?.getTime() ?? 0)
      );

      let attempts = 0;
      for (const { item, isImage } of candidates) {
        const { page, fb_post_id: postId, wp_post_url: articleUrl } = item;
        if (!page?.page_token_encrypted || !postId || !articleUrl) continue;
        if (isImage && !item.fb_video_id && 'comment_step' in item && item.comment_step === 2) continue;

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
          if (views < ZTTEAM_VIDEO_LINK_VIEW_THRESHOLD) continue;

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
            this.logger.log(`Đã gắn link cho video ${videoId} sau ${views} lượt xem`);
          }
          if (result.isRateLimit || attempts >= 3) break;
          await new Promise((resolve) => setTimeout(resolve, 3000));
        } catch (error: any) {
          const graphError = error.response?.data?.error;
          this.logger.warn(`Không thể kiểm tra hoặc gắn link cho video ${videoId}: ${graphError?.message || error.message}`);
          if ([4, 17, 32, 368, 613].includes(graphError?.code)) break;
        }
      }
    } catch (error: any) {
      this.logger.error(`Lỗi theo dõi lượt xem: ${error.message}`);
    } finally {
      this.isRunning = false;
    }
  }
}
