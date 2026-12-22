import { Controller, Get, Post, Delete, Param, Body, UploadedFile, UseInterceptors, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ZTTeamBgmService } from './bgm.service';
import { ZTTeamStockVideoService } from './stock-video.service';
import { ZTTeamHookVideoService } from './hook-video.service';
import * as os from 'os';
const { diskStorage } = require('multer');

@Controller('media')
export class ZTTeamMediaController {
  constructor(
    private readonly bgmService: ZTTeamBgmService,
    private readonly stockVideoService: ZTTeamStockVideoService,
    private readonly hookVideoService: ZTTeamHookVideoService,
  ) {}

  /**
   * ZTTeam: Lấy danh sách nhạc nền BGM trong thư viện
   * GET /api/media/bgm
   */
  @Get('bgm')
  async ztteam_getBgmList() {
    const list = await this.bgmService.ztteam_getBgmList();
    return {
      success: true,
      data: list,
    };
  }

  /**
   * ZTTeam: Tải file nhạc nền BGM mới lên hệ thống
   * POST /api/media/bgm/upload
   */
  @Post('bgm/upload')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: os.tmpdir(),
    }),
    limits: {
      fileSize: 30 * 1024 * 1024, /** Tối đa 30MB */
    },
  }))
  async ztteam_uploadBgm(@UploadedFile() file: any) {
    if (!file) {
      throw new BadRequestException('Không tìm thấy file tải lên');
    }

    const item = await this.bgmService.ztteam_saveBgmFile(file);
    return {
      success: true,
      message: 'Tải file âm thanh lên thư viện thành công!',
      data: item,
    };
  }

  /**
   * ZTTeam: Xóa file nhạc nền BGM khỏi hệ thống
   * DELETE /api/media/bgm/:filename
   */
  @Delete('bgm/:filename')
  async ztteam_deleteBgm(@Param('filename') filename: string) {
    if (!filename) {
      throw new BadRequestException('Vui lòng chỉ định tên file âm thanh cần xóa');
    }

    await this.bgmService.ztteam_deleteBgmFile(filename);
    return {
      success: true,
      message: 'Đã xóa file âm thanh thành công!',
    };
  }

  /**
   * ZTTeam: Lấy danh sách Video Stock nền trong kho tự động
   * GET /api/media/stock-videos
   */
  @Get('stock-videos')
  async ztteam_getStockVideos() {
    const list = await this.stockVideoService.ztteam_getStockVideoList();
    return {
      success: true,
      data: list,
    };
  }

  /**
   * ZTTeam: Kích hoạt tự động tải thêm Video Stock thiên nhiên từ nguồn miễn phí (Mixkit / Pexels)
   * POST /api/media/stock-videos/auto-sync
   */
  @Post('stock-videos/auto-sync')
  async ztteam_autoSyncStockVideos(@Body() body: { count?: number; categories?: string[] }) {
    const result = await this.stockVideoService.ztteam_autoSyncStockVideos({
      count: body?.count ? Number(body.count) : 6,
      categories: Array.isArray(body?.categories) ? body.categories : undefined,
    });
    return {
      success: true,
      message: result.downloaded > 0
        ? `Đã tự động tải thêm ${result.downloaded} video stock mới (Tổng kho: ${result.total} clip)!`
        : `Kho video stock đã đủ hoặc không có clip mới (Tổng kho: ${result.total} clip).`,
      data: result,
    };
  }

  /**
   * ZTTeam: Tải lên thủ công file Video Stock nền bổ sung
   * POST /api/media/stock-videos/upload
   */
  @Post('stock-videos/upload')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: os.tmpdir(),
    }),
    limits: {
      fileSize: 80 * 1024 * 1024, /** Tối đa 80MB */
    },
  }))
  async ztteam_uploadStockVideo(@UploadedFile() file: any) {
    if (!file) {
      throw new BadRequestException('Không tìm thấy file video tải lên');
    }

    const item = await this.stockVideoService.ztteam_saveStockVideoFile(file);
    return {
      success: true,
      message: 'Tải lên video stock nền thành công!',
      data: item,
    };
  }

  /**
   * ZTTeam: Xóa 1 Video Stock nền khỏi kho
   * DELETE /api/media/stock-videos/:filename
   */
  @Delete('stock-videos/:filename')
  async ztteam_deleteStockVideo(@Param('filename') filename: string) {
    if (!filename) {
      throw new BadRequestException('Vui lòng chỉ định tên file video cần xóa');
    }

    await this.stockVideoService.ztteam_deleteStockVideoFile(filename);
    return {
      success: true,
      message: 'Đã xóa video stock thành công!',
    };
  }

  /**
   * ZTTeam: Kích hoạt render Video Hook / Text Story / Stock Story thủ công
   * POST /api/media/hook-render/:imageId
   */
  @Post('hook-render/:imageId')
  async ztteam_triggerHookRender(
    @Param('imageId') imageId: string,
    @Body() body: { bgm?: string; videoEngine?: string; stockCardTheme?: string; stockBannerStyle?: string },
  ) {
    const result = await this.hookVideoService.ztteam_renderHookVideo(imageId, {
      bgmFilename: body?.bgm,
      videoEngine: body?.videoEngine,
      stockCardTheme: body?.stockCardTheme,
      stockBannerStyle: body?.stockBannerStyle,
    });
    return result;
  }
}
