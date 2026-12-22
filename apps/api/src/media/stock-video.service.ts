import {
  Injectable,
  Logger,
  BadRequestException,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import { execFile } from 'child_process';
import { PrismaService } from '../prisma/prisma.service';
import { ztteam_getStockVideosPath } from '../common/ztteam_storage.util';

export interface ZTTeamStockVideoItem {
  id: string;
  filename: string;
  name: string;
  category: string;
  source: 'mixkit' | 'pexels' | 'upload';
  url: string;
  size_bytes: number;
  size_formatted: string;
  created_at: string;
}

const MIXKIT_SCENIC_CATEGORIES = [
  'landscape',
  'mountains',
  'forest',
  'waterfall',
  'clouds',
  'sunset',
  'ocean',
];

const NON_SCENIC_CLIP_REGEX = /\b(woman|women|man|men|girl|boy|couple|people|person|danc\w*|model|portrait|party|singer|fitness|yoga|selfie|face|smiling|fashion|wedding|crowd)\b/i;

const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm', '.m4v'];
const MIN_CLIP_BYTES = 250 * 1024; // 250 KB minimum valid clip
const MAX_AUTO_POOL_CLIPS = 36;
const TARGET_BOOT_POOL_CLIPS = 12;
const TARGET_DAILY_POOL_CLIPS = 20;

@Injectable()
export class ZTTeamStockVideoService implements OnApplicationBootstrap {
  private readonly logger = new Logger('ZTTeamStockVideoService');
  private isSyncing = false;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap() {
    if (process.env.ENABLE_AUTO_CRON === 'false') return;
    // Khởi động sau 8s để không làm chậm quá trình boot API
    setTimeout(() => {
      this.ztteam_ensureMinimumStockPool(TARGET_BOOT_POOL_CLIPS).catch((err) => {
        this.logger.warn(`[StockVideo] Tự động đồng bộ ban đầu thất bại: ${err?.message || err}`);
      });
    }, 8000);
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async ztteam_dailyAutoSyncCron() {
    if (process.env.ENABLE_AUTO_CRON === 'false') return;
    await this.ztteam_ensureMinimumStockPool(TARGET_DAILY_POOL_CLIPS).catch((err) => {
      this.logger.warn(`[StockVideo] Cron đồng bộ hàng ngày lỗi: ${err?.message || err}`);
    });
  }

  private async ztteam_ensureMinimumStockPool(targetCount: number) {
    const existing = await this.ztteam_getStockVideoList();
    if (existing.length >= targetCount) {
      return;
    }
    const missing = Math.min(10, targetCount - existing.length);
    this.logger.log(`[StockVideo] Kho hiện có ${existing.length}/${targetCount} clip. Đang tự động tải thêm ${missing} video stock thiên nhiên...`);
    await this.ztteam_autoSyncStockVideos({ count: missing });
  }

  /**
   * Kiểm tra tính hợp lệ của file video bằng ffprobe (có stream video, thời lượng >= 3s)
   */
  async ztteam_probeVideoMeta(filePath: string): Promise<{ valid: boolean; duration: number; width: number; height: number }> {
    return new Promise((resolve) => {
      execFile(
        'ffprobe',
        [
          '-v', 'error',
          '-select_streams', 'v:0',
          '-show_entries', 'stream=width,height:format=duration',
          '-of', 'json',
          filePath,
        ],
        { timeout: 12000 },
        (error, stdout) => {
          if (error) {
            resolve({ valid: false, duration: 0, width: 0, height: 0 });
            return;
          }
          try {
            const parsed = JSON.parse(stdout || '{}');
            const stream = parsed?.streams?.[0];
            const width = Number(stream?.width || 0);
            const height = Number(stream?.height || 0);
            const duration = Number(parsed?.format?.duration || 0);
            resolve({
              valid: width >= 320 && height >= 240 && Number.isFinite(duration) && duration >= 3,
              duration: Number.isFinite(duration) ? duration : 0,
              width,
              height,
            });
          } catch {
            resolve({ valid: false, duration: 0, width: 0, height: 0 });
          }
        },
      );
    });
  }

  /**
   * Lấy danh sách toàn bộ Video Stock nền trong kho
   */
  async ztteam_getStockVideoList(): Promise<ZTTeamStockVideoItem[]> {
    const dir = ztteam_getStockVideosPath();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      return [];
    }

    const files = fs.readdirSync(dir);
    const items: ZTTeamStockVideoItem[] = [];

    for (const filename of files) {
      const ext = path.extname(filename).toLowerCase();
      if (!VIDEO_EXTENSIONS.includes(ext) || filename.endsWith('.tmp')) continue;

      const fullPath = path.join(dir, filename);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile() || stat.size < MIN_CLIP_BYTES) continue;

        let source: 'mixkit' | 'pexels' | 'upload' = 'upload';
        let category = 'scenic';
        if (filename.startsWith('mixkit_')) {
          source = 'mixkit';
          const parts = filename.split('_');
          if (parts.length >= 3) category = parts[1];
        } else if (filename.startsWith('pexels_')) {
          source = 'pexels';
          const parts = filename.split('_');
          if (parts.length >= 3) category = parts[1];
        }

        const nameWithoutExt = path.basename(filename, ext).replace(/[_-]/g, ' ');
        const formattedName = nameWithoutExt
          .split(' ')
          .filter(Boolean)
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ');

        items.push({
          id: filename,
          filename,
          name: formattedName,
          category,
          source,
          url: `/storage/stock_videos/${filename}`,
          size_bytes: stat.size,
          size_formatted: (stat.size / (1024 * 1024)).toFixed(2) + ' MB',
          created_at: stat.birthtime ? stat.birthtime.toISOString() : new Date().toISOString(),
        });
      } catch {
        // Bỏ qua file lỗi
      }
    }

    items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    return items;
  }

  /**
   * Tải 1 file video từ URL về thư mục stock_videos và xác thực bằng ffprobe
   */
  private async ztteam_downloadAndValidateClip(url: string, targetFilename: string): Promise<boolean> {
    const dir = ztteam_getStockVideosPath();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const finalPath = path.join(dir, targetFilename);
    if (fs.existsSync(finalPath)) {
      return false; // Đã tồn tại
    }

    const tmpPath = `${finalPath}.tmp`;
    try {
      const response = await axios.get(url, {
        responseType: 'stream',
        timeout: 45000,
        maxRedirects: 5,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: 'video/mp4,video/*,*/*;q=0.8',
        },
      });

      const contentType = String(response.headers['content-type'] || '').toLowerCase();
      if (contentType && !contentType.includes('video') && !contentType.includes('octet-stream')) {
        return false;
      }

      await new Promise<void>((resolve, reject) => {
        const writer = fs.createWriteStream(tmpPath);
        let downloadedBytes = 0;
        const MAX_BYTES = 28 * 1024 * 1024; // Giới hạn 28MB/clip để tiết kiệm dung lượng

        response.data.on('data', (chunk: Buffer) => {
          downloadedBytes += chunk.length;
          if (downloadedBytes > MAX_BYTES) {
            response.data.destroy(new Error('File vượt quá 28MB'));
          }
        });

        response.data.pipe(writer);
        writer.on('finish', () => resolve());
        writer.on('error', (err) => reject(err));
        response.data.on('error', (err: Error) => {
          writer.destroy();
          reject(err);
        });
      });

      const stat = fs.statSync(tmpPath);
      if (stat.size < MIN_CLIP_BYTES) {
        fs.unlinkSync(tmpPath);
        return false;
      }

      const probe = await this.ztteam_probeVideoMeta(tmpPath);
      if (!probe.valid) {
        fs.unlinkSync(tmpPath);
        return false;
      }

      fs.renameSync(tmpPath, finalPath);
      this.logger.log(
        `[StockVideo] Đã tải tự động: ${targetFilename} (${(stat.size / 1024 / 1024).toFixed(2)} MB, ${probe.width}x${probe.height}, ${probe.duration.toFixed(1)}s)`,
      );
      return true;
    } catch (err: any) {
      try {
        if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
      this.logger.warn(`[StockVideo] Bỏ qua clip ${targetFilename}: ${err?.message || err}`);
      return false;
    }
  }

  /**
   * Thu thập danh sách clip thiên nhiên miễn phí từ Mixkit (Zero-config, không cần API key)
   */
  private async ztteam_discoverMixkitClips(categories: string[]): Promise<Array<{ id: string; category: string; url: string }>> {
    const discovered: Array<{ id: string; category: string; url: string }> = [];
    const seenIds = new Set<string>();

    const shuffledCategories = [...categories].sort(() => Math.random() - 0.5);
    for (const category of shuffledCategories) {
      try {
        const res = await axios.get(`https://mixkit.co/free-stock-video/${encodeURIComponent(category)}/`, {
          timeout: 15000,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml',
          },
        });
        const html = String(res.data || '');
        const regex = /assets\.mixkit\.co\/videos\/(\d+)\/\1-(?:720|360)\.mp4|assets\.mixkit\.co\/videos\/(\d+)\//g;
        let match: RegExpExecArray | null;
        while ((match = regex.exec(html)) !== null) {
          const id = match[1] || match[2];
          if (!id || seenIds.has(id)) continue;
          const contextStart = Math.max(0, match.index - 220);
          const contextEnd = Math.min(html.length, match.index + 320);
          const snippet = html.slice(contextStart, contextEnd);
          if (NON_SCENIC_CLIP_REGEX.test(snippet)) continue;
          seenIds.add(id);
          discovered.push({
            id,
            category,
            url: `https://assets.mixkit.co/videos/${id}/${id}-720.mp4`,
          });
        }
      } catch (err: any) {
        this.logger.warn(`[StockVideo] Không thể lấy danh mục Mixkit "${category}": ${err?.message || err}`);
      }
    }

    return discovered.sort(() => Math.random() - 0.5);
  }

  /**
   * Nguồn bổ sung từ Pexels Video API (nếu quản trị viên cấu hình pexels_api_key)
   */
  private async ztteam_discoverPexelsClips(categories: string[]): Promise<Array<{ id: string; category: string; url: string }>> {
    let apiKey = process.env.PEXELS_API_KEY || '';
    if (!apiKey) {
      const setting = await this.prisma.ztteam_settings.findUnique({ where: { key: 'pexels_api_key' } }).catch(() => null);
      apiKey = setting?.value?.trim() || '';
    }
    if (!apiKey) return [];

    const discovered: Array<{ id: string; category: string; url: string }> = [];
    const queries = categories.length > 0 ? categories.slice(0, 3) : ['nature landscape', 'mountains clouds', 'forest sun'];

    for (const q of queries) {
      try {
        const res = await axios.get('https://api.pexels.com/videos/search', {
          params: { query: q, orientation: 'portrait', per_page: 10 },
          headers: { Authorization: apiKey },
          timeout: 15000,
        });
        const videos = Array.isArray(res.data?.videos) ? res.data.videos : [];
        for (const v of videos) {
          const files = Array.isArray(v.video_files) ? v.video_files : [];
          const candidate =
            files.find((f: any) => f.file_type === 'video/mp4' && f.height >= 720 && f.height <= 1920) ||
            files.find((f: any) => f.file_type === 'video/mp4');
          if (candidate?.link && v.id) {
            discovered.push({
              id: String(v.id),
              category: q.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'scenic',
              url: candidate.link,
            });
          }
        }
      } catch (err: any) {
        this.logger.warn(`[StockVideo] Pexels search "${q}" thất bại: ${err?.message || err}`);
      }
    }

    return discovered;
  }

  /**
   * Tự động tải thêm Video Stock thiên nhiên về lưu local (storage/stock_videos/)
   */
  async ztteam_autoSyncStockVideos(options?: {
    count?: number;
    categories?: string[];
  }): Promise<{ downloaded: number; total: number; files: string[] }> {
    if (this.isSyncing) {
      const current = await this.ztteam_getStockVideoList();
      return { downloaded: 0, total: current.length, files: [] };
    }

    this.isSyncing = true;
    try {
      const existing = await this.ztteam_getStockVideoList();
      const existingNames = new Set(existing.map((i) => i.filename));
      const roomLeft = Math.max(0, MAX_AUTO_POOL_CLIPS - existing.length);
      const targetDownload = Math.min(Math.max(1, options?.count || 6), Math.max(1, roomLeft));

      const categories = options?.categories?.length ? options.categories : MIXKIT_SCENIC_CATEGORIES;

      // Ưu tiên Pexels nếu có API key, song song dùng Mixkit miễn phí làm nguồn chính
      const [pexelsCandidates, mixkitCandidates] = await Promise.all([
        this.ztteam_discoverPexelsClips(categories),
        this.ztteam_discoverMixkitClips(categories),
      ]);

      const queue: Array<{ filename: string; url: string }> = [
        ...pexelsCandidates.map((c) => ({ filename: `pexels_${c.category}_${c.id}.mp4`, url: c.url })),
        ...mixkitCandidates.map((c) => ({ filename: `mixkit_${c.category}_${c.id}.mp4`, url: c.url })),
      ].filter((item) => !existingNames.has(item.filename));

      const downloadedFiles: string[] = [];
      for (const item of queue) {
        if (downloadedFiles.length >= targetDownload) break;
        const ok = await this.ztteam_downloadAndValidateClip(item.url, item.filename);
        if (ok) {
          downloadedFiles.push(item.filename);
        }
      }

      const updatedList = await this.ztteam_getStockVideoList();
      return {
        downloaded: downloadedFiles.length,
        total: updatedList.length,
        files: downloadedFiles,
      };
    } finally {
      this.isSyncing = false;
    }
  }

  /**
   * Cho phép tải lên thủ công video stock bổ sung nếu muốn
   */
  async ztteam_saveStockVideoFile(file: any): Promise<ZTTeamStockVideoItem> {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn file video để tải lên');
    }

    const originalExt = path.extname(file.originalname).toLowerCase();
    if (!VIDEO_EXTENSIONS.includes(originalExt)) {
      throw new BadRequestException(`Định dạng không hỗ trợ: ${originalExt}. Chỉ chấp nhận MP4, MOV, WEBM.`);
    }

    const dir = ztteam_getStockVideosPath();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    const baseName = path
      .basename(file.originalname, originalExt)
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '_')
      .replace(/_+/g, '_')
      .substring(0, 50);

    const safeFilename = `upload_${baseName}_${Date.now()}${originalExt}`;
    const targetPath = path.join(dir, safeFilename);

    fs.copyFileSync(file.path, targetPath);
    try {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
    } catch {
      // ignore
    }

    const probe = await this.ztteam_probeVideoMeta(targetPath);
    if (!probe.valid) {
      fs.unlinkSync(targetPath);
      throw new BadRequestException('File video không hợp lệ hoặc bị hỏng (thời lượng phải >= 3 giây).');
    }

    const stat = fs.statSync(targetPath);
    this.logger.log(`[StockVideo] Uploaded custom clip: ${safeFilename} (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);

    return {
      id: safeFilename,
      filename: safeFilename,
      name: baseName.replace(/_/g, ' '),
      category: 'custom',
      source: 'upload',
      url: `/storage/stock_videos/${safeFilename}`,
      size_bytes: stat.size,
      size_formatted: (stat.size / (1024 * 1024)).toFixed(2) + ' MB',
      created_at: new Date().toISOString(),
    };
  }

  async ztteam_deleteStockVideoFile(filename: string): Promise<boolean> {
    const dir = ztteam_getStockVideosPath();
    const targetPath = path.join(dir, path.basename(filename));

    if (!fs.existsSync(targetPath)) {
      throw new NotFoundException(`Không tìm thấy video stock: ${filename}`);
    }

    fs.unlinkSync(targetPath);
    this.logger.log(`[StockVideo] Deleted clip: ${filename}`);
    return true;
  }

  /**
   * Chọn 1 video stock nền ngẫu nhiên (hoặc theo filename chỉ định).
   * Nếu kho đang trống, tự động tải ngay 3 clip từ Mixkit để render không bị gián đoạn.
   */
  async ztteam_resolveStockVideoPath(preferredFilename?: string | null): Promise<string | null> {
    const dir = ztteam_getStockVideosPath();
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    if (preferredFilename) {
      const selected = path.join(dir, path.basename(preferredFilename));
      if (fs.statSync(selected, { throwIfNoEntry: false })?.isFile()) {
        return selected;
      }
    }

    let list = await this.ztteam_getStockVideoList();
    if (list.length === 0) {
      this.logger.log('[StockVideo] Kho đang trống, kích hoạt tự động tải gấp 3 clip stock thiên nhiên...');
      await this.ztteam_autoSyncStockVideos({ count: 3 });
      list = await this.ztteam_getStockVideoList();
    }

    if (list.length === 0) {
      return null;
    }

    const picked = list[Math.floor(Math.random() * list.length)];
    return path.join(dir, picked.filename);
  }
}
