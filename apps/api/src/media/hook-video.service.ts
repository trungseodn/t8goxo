import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ZTTeamAIService } from '../ai/ai.service';
import { ZTTeamBgmService } from './bgm.service';
import { ZTTeamStockVideoService } from './stock-video.service';
import { TelegramService, ztteam_extractErrorMessage } from '../telegram/telegram.service';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { ztteam_getVideosPath, ztteam_getImagesPath, ztteam_getSourceOriginalsPath } from '../common/ztteam_storage.util';
import * as path from 'path';
import * as fs from 'fs';
import { exec, execFile } from 'child_process';
import sharp from 'sharp';
import puppeteer from 'puppeteer';
import axios from 'axios';

/**
 * Danh sách 24 bộ màu Dark Seamless sang trọng, cao cấp cho Video Reel
 * Tuyệt đối không dùng màu Hồng và Tím theo quy chuẩn ZTTeam & AGENTS.md
 */
export const ZTTEAM_REEL_PALETTES = [
  {
    name: 'Dark Teal / Cyan (Mặc định)',
    background: 'linear-gradient(180deg, #022a31 0%, #011d22 50%, #011114 100%)',
    highlightColor: '#f3c35b',
    accentBorder: '#f3c35b',
    avatarGrad: 'linear-gradient(135deg, #0a7075, #005f73)',
  },
  {
    name: 'Midnight Navy (Xanh Biển Sâu)',
    background: 'linear-gradient(180deg, #061e38 0%, #031224 50%, #020b17 100%)',
    highlightColor: '#f3c35b',
    accentBorder: '#f3c35b',
    avatarGrad: 'linear-gradient(135deg, #1d4ed8, #0369a1)',
  },
  {
    name: 'Dark Emerald (Xanh Ngọc Bích)',
    background: 'linear-gradient(180deg, #062b1e 0%, #031c13 50%, #010f0a 100%)',
    highlightColor: '#f3c35b',
    accentBorder: '#f3c35b',
    avatarGrad: 'linear-gradient(135deg, #059669, #065f46)',
  },
  {
    name: 'Obsidian Slate (Đen Xám Khói)',
    background: 'linear-gradient(180deg, #1c2128 0%, #13171d 50%, #0a0d12 100%)',
    highlightColor: '#f6c445',
    accentBorder: '#f6c445',
    avatarGrad: 'linear-gradient(135deg, #374151, #1f2937)',
  },
  {
    name: 'Smoked Espresso (Nâu Cà Phê Gỗ Mun)',
    background: 'linear-gradient(180deg, #2b1d0c 0%, #1a1107 50%, #0e0904 100%)',
    highlightColor: '#f3c35b',
    accentBorder: '#f3c35b',
    avatarGrad: 'linear-gradient(135deg, #78350f, #451a03)',
  },
  {
    name: 'Gunmetal Blue (Xám Xanh Nòng Súng)',
    background: 'linear-gradient(180deg, #112233 0%, #0b1622 50%, #060c14 100%)',
    highlightColor: '#f3c35b',
    accentBorder: '#f3c35b',
    avatarGrad: 'linear-gradient(135deg, #0284c7, #075985)',
  },
  {
    name: 'Forest Pine (Xanh Rừng Thông)',
    background: 'linear-gradient(180deg, #08281a 0%, #051a11 50%, #03130c 100%)',
    highlightColor: '#34d399',
    accentBorder: '#10b981',
    avatarGrad: 'linear-gradient(135deg, #15803d, #064e3b)',
  },
  {
    name: 'Royal Sapphire (Xanh Lam Hoàng Gia)',
    background: 'linear-gradient(180deg, #0c2340 0%, #07172b 50%, #040f1c 100%)',
    highlightColor: '#60a5fa',
    accentBorder: '#3b82f6',
    avatarGrad: 'linear-gradient(135deg, #2563eb, #1e3a8a)',
  },
  {
    name: 'Charcoal Black (Đen Than Hoạt Tính)',
    background: 'linear-gradient(180deg, #18181b 0%, #101013 50%, #09090b 100%)',
    highlightColor: '#fbbf24',
    accentBorder: '#eab308',
    avatarGrad: 'linear-gradient(135deg, #52525b, #27272a)',
  },
  {
    name: 'Rustic Walnut (Nâu Gỗ Óc Chó)',
    background: 'linear-gradient(180deg, #331c0e 0%, #201108 50%, #140a05 100%)',
    highlightColor: '#f59e0b',
    accentBorder: '#d97706',
    avatarGrad: 'linear-gradient(135deg, #92400e, #451a03)',
  },
  {
    name: 'Deep Abyss (Xanh Thẳm Đại Dương)',
    background: 'linear-gradient(180deg, #071a2c 0%, #04101c 50%, #020912 100%)',
    highlightColor: '#38bdf8',
    accentBorder: '#0284c7',
    avatarGrad: 'linear-gradient(135deg, #0369a1, #082f49)',
  },
  {
    name: 'Jade Green (Xanh Ngọc Thạch)',
    background: 'linear-gradient(180deg, #0a2e23 0%, #051d16 50%, #03140f 100%)',
    highlightColor: '#4ade80',
    accentBorder: '#22c55e',
    avatarGrad: 'linear-gradient(135deg, #16a34a, #14532d)',
  },
  {
    name: 'Dark Copper (Đồng Đỏ Trầm)',
    background: 'linear-gradient(180deg, #351a10 0%, #22100a 50%, #150a06 100%)',
    highlightColor: '#fb923c',
    accentBorder: '#ea580c',
    avatarGrad: 'linear-gradient(135deg, #b45309, #7c2d12)',
  },
  {
    name: 'Titanium Gray (Xám Titan Ánh Kim)',
    background: 'linear-gradient(180deg, #1e293b 0%, #131b27 50%, #0b0f17 100%)',
    highlightColor: '#38bdf8',
    accentBorder: '#0ea5e9',
    avatarGrad: 'linear-gradient(135deg, #475569, #1e293b)',
  },
  {
    name: 'Golden Bronze (Đồng Vàng Ánh Kim)',
    background: 'linear-gradient(180deg, #2a200b 0%, #1b1407 50%, #110d04 100%)',
    highlightColor: '#facc15',
    accentBorder: '#eab308',
    avatarGrad: 'linear-gradient(135deg, #a16207, #713f12)',
  },
  {
    name: 'Deep Olive (Xanh Rêu Quân Đội)',
    background: 'linear-gradient(180deg, #1e2610 0%, #13190a 50%, #0c1006 100%)',
    highlightColor: '#a3e635',
    accentBorder: '#84cc16',
    avatarGrad: 'linear-gradient(135deg, #4d7c0f, #365314)',
  },
  {
    name: 'Midnight Cobalt (Xanh Lam Đêm Muộn)',
    background: 'linear-gradient(180deg, #0f172a 0%, #080d19 50%, #020617 100%)',
    highlightColor: '#93c5fd',
    accentBorder: '#3b82f6',
    avatarGrad: 'linear-gradient(135deg, #1d4ed8, #0f172a)',
  },
  {
    name: 'Dark Amber (Hổ Phách Sẫm)',
    background: 'linear-gradient(180deg, #2e1b09 0%, #1d1105 50%, #120a03 100%)',
    highlightColor: '#f59e0b',
    accentBorder: '#d97706',
    avatarGrad: 'linear-gradient(135deg, #b45309, #78350f)',
  },
  {
    name: 'Smoky Quartz (Thạch Anh Khói)',
    background: 'linear-gradient(180deg, #202024 0%, #151518 50%, #0d0d10 100%)',
    highlightColor: '#e2e8f0',
    accentBorder: '#94a3b8',
    avatarGrad: 'linear-gradient(135deg, #64748b, #334155)',
  },
  {
    name: 'Burgundy Dusk (Đỏ Rượu Vang Trầm)',
    background: 'linear-gradient(180deg, #2e1114 0%, #1d090b 50%, #130608 100%)',
    highlightColor: '#fca5a5',
    accentBorder: '#ef4444',
    avatarGrad: 'linear-gradient(135deg, #991b1b, #450a0a)',
  },
  {
    name: 'Oceanic Slate (Xanh Xám Sóng Ngầm)',
    background: 'linear-gradient(180deg, #0f242c 0%, #09171c 50%, #050f13 100%)',
    highlightColor: '#2dd4bf',
    accentBorder: '#0d9488',
    avatarGrad: 'linear-gradient(135deg, #0f766e, #134e4a)',
  },
  {
    name: 'Dark Terracotta (Đất Nung Đêm Sẫm)',
    background: 'linear-gradient(180deg, #31170d 0%, #1f0e08 50%, #130905 100%)',
    highlightColor: '#fdba74',
    accentBorder: '#f97316',
    avatarGrad: 'linear-gradient(135deg, #c2410c, #7c2d12)',
  },
  {
    name: 'Nordic Shadow (Bóng Tối Bắc Âu)',
    background: 'linear-gradient(180deg, #151d28 0%, #0e131b 50%, #080c10 100%)',
    highlightColor: '#7dd3fc',
    accentBorder: '#0284c7',
    avatarGrad: 'linear-gradient(135deg, #0369a1, #0c4a6e)',
  },
  {
    name: 'Iron Carbon (Thép Carbon Đen Sâu)',
    background: 'linear-gradient(180deg, #14171a 0%, #0c0e10 50%, #070809 100%)',
    highlightColor: '#fcd34d',
    accentBorder: '#f59e0b',
    avatarGrad: 'linear-gradient(135deg, #4b5563, #111827)',
  },
];

/**
 * Gán mỗi Fanpage 1 màu sắc cố định dựa trên thuật toán băm (Deterministic Hash)
 * Giúp mỗi Page luôn giữ đúng 1 màu nhận diện thương hiệu đặc trưng nhất quán
 */
export function ztteam_getPageReelPalette(pageIdOrName?: string) {
  if (!pageIdOrName) return ZTTEAM_REEL_PALETTES[0];
  let hash = 0;
  for (let i = 0; i < pageIdOrName.length; i++) {
    hash = (hash << 5) - hash + pageIdOrName.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % ZTTEAM_REEL_PALETTES.length;
  return ZTTEAM_REEL_PALETTES[index];
}

/**
 * ZTTeam: 3 bộ tông màu điện ảnh cao cấp cho Text Story Reel (Tuyệt đối KHÔNG dùng màu Hồng/Tím)
 */
export const ZTTEAM_TEXT_STORY_THEMES = [
  {
    id: 'style1_cyan',
    name: 'Midnight Teal & Cyan',
    bgGradient: 'radial-gradient(ellipse at 85% 15%, #072635 0%, #030d15 45%, #010408 100%)',
    aura1: 'rgba(6, 182, 212, 0.55)',
    aura2: 'rgba(13, 148, 136, 0.60)',
    aura3: 'rgba(217, 119, 6, 0.40)',
    cardBg: 'rgba(6, 20, 32, 0.46)',
    cardBorder: '1.8px solid rgba(56, 189, 248, 0.35)',
    cardGlow: '0 32px 85px rgba(0, 0, 0, 0.88), 0 0 45px rgba(6, 182, 212, 0.22)',
    hookColor: '#fbbf24',
    hlColor: '#fbbf24',
    textColor: '#e2e8f0',
    ctaColor: '#38bdf8',
    verifiedColor: '#1877F2',
  },
  {
    id: 'style2_amber',
    name: 'Obsidian Bronze & Champagne Gold',
    bgGradient: 'radial-gradient(ellipse at 75% 20%, #2a1a08 0%, #0f0a04 45%, #030201 100%)',
    aura1: 'rgba(245, 158, 11, 0.52)',
    aura2: 'rgba(180, 83, 9, 0.60)',
    aura3: 'rgba(30, 41, 59, 0.65)',
    cardBg: 'rgba(24, 16, 9, 0.48)',
    cardBorder: '1.8px solid rgba(245, 158, 11, 0.38)',
    cardGlow: '0 32px 85px rgba(0, 0, 0, 0.9), 0 0 45px rgba(245, 158, 11, 0.25)',
    hookColor: '#fde047',
    hlColor: '#fde047',
    textColor: '#f1ede6',
    ctaColor: '#fbbf24',
    verifiedColor: '#1877F2',
  },
  {
    id: 'style3_cobalt',
    name: 'Deep Space Cobalt & Electric Cyan',
    bgGradient: 'radial-gradient(ellipse at 80% 25%, #0c204c 0%, #040c1e 45%, #01040c 100%)',
    aura1: 'rgba(37, 99, 235, 0.52)',
    aura2: 'rgba(14, 165, 233, 0.55)',
    aura3: 'rgba(30, 58, 138, 0.62)',
    cardBg: 'rgba(8, 18, 42, 0.46)',
    cardBorder: '1.8px solid rgba(96, 165, 250, 0.38)',
    cardGlow: '0 32px 85px rgba(0, 0, 0, 0.88), 0 0 45px rgba(37, 99, 235, 0.25)',
    hookColor: '#facc15',
    hlColor: '#facc15',
    textColor: '#e6edf5',
    ctaColor: '#60a5fa',
    verifiedColor: '#1877F2',
  },
];

export function ztteam_getTextStoryTheme(pageIdOrName?: string) {
  if (!pageIdOrName) return ZTTEAM_TEXT_STORY_THEMES[0];
  let hash = 0;
  for (let i = 0; i < pageIdOrName.length; i++) {
    hash = (hash << 5) - hash + pageIdOrName.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % ZTTEAM_TEXT_STORY_THEMES.length;
  return ZTTEAM_TEXT_STORY_THEMES[index];
}

/**
 * ZTTeam Stock Video Story Card Themes (6 bộ màu chuẩn Editorial, TUYỆT ĐỐI KHÔNG Hồng/Tím)
 */
export interface ZTTeamStockCardTheme {
  id: string;
  name: string;
  panelBg: string;
  textColor: string;
  highlightColor: string;
  barColor: string;
  cardBorder: string;
  isLight: boolean;
}

export const ZTTEAM_STOCK_CARD_THEMES: ZTTeamStockCardTheme[] = [
  {
    id: 'dark_navy_gold',
    name: 'Dark Navy & Gold (Kinh điển)',
    panelBg: '#0B2447',
    textColor: '#F8FAFC',
    highlightColor: '#FACC15',
    barColor: '#FACC15',
    cardBorder: 'rgba(255, 255, 255, 0.14)',
    isLight: false,
  },
  {
    id: 'vintage_parchment_crimson',
    name: 'Vintage Parchment & Crimson (Báo cổ)',
    panelBg: '#F3E5CE',
    textColor: '#111827',
    highlightColor: '#991B1B',
    barColor: '#B91C1C',
    cardBorder: 'rgba(120, 53, 15, 0.25)',
    isLight: true,
  },
  {
    id: 'deep_forest_amber',
    name: 'Deep Forest & Amber (Quân sự cổ)',
    panelBg: '#07271D',
    textColor: '#F8FAFC',
    highlightColor: '#FBBF24',
    barColor: '#F59E0B',
    cardBorder: 'rgba(251, 191, 36, 0.22)',
    isLight: false,
  },
  {
    id: 'obsidian_gold',
    name: 'Obsidian Slate & Gold (Tư liệu tối)',
    panelBg: '#111827',
    textColor: '#F1F5F9',
    highlightColor: '#F59E0B',
    barColor: '#F59E0B',
    cardBorder: 'rgba(245, 158, 11, 0.22)',
    isLight: false,
  },
  {
    id: 'warm_ivory_navy',
    name: 'Warm Ivory & Royal Blue (Trang sách)',
    panelBg: '#F7F3EA',
    textColor: '#0F172A',
    highlightColor: '#1D4ED8',
    barColor: '#1D4ED8',
    cardBorder: 'rgba(15, 23, 42, 0.18)',
    isLight: true,
  },
  {
    id: 'espresso_champagne',
    name: 'Smoked Espresso & Champagne (Cổ điển)',
    panelBg: '#23150B',
    textColor: '#FEF9EE',
    highlightColor: '#FCD34D',
    barColor: '#EAB308',
    cardBorder: 'rgba(252, 211, 77, 0.22)',
    isLight: false,
  },
];

/**
 * ZTTeam Compact Banner Headline Styles (8 mẫu gọn tinh tế trên ảnh + none)
 */
export const ZTTEAM_STOCK_BANNER_STYLES = [
  { id: 'classic_breaking', name: 'Classic Breaking (Vàng + Đỏ)' },
  { id: 'gold_tape', name: 'Gold Archive Tape (Dải vàng + Đỏ)' },
  { id: 'navy_ribbon', name: 'Navy Ribbon (Xanh hải quân + Vàng)' },
  { id: 'vintage_stamp', name: 'Vintage Newspaper (Tem báo cổ)' },
  { id: 'emerald_intel', name: 'Declassified Intel (Hồ sơ mật xanh rêu)' },
  { id: 'cinema_lower_third', name: 'Cinema Lower-Third (Kính tối + Thanh đỏ)' },
  { id: 'bronze_chronicle', name: 'Bronze Chronicle (Đồng cổ viền vàng)' },
  { id: 'clean_minimal', name: 'Clean Editorial Scrim (Tối giản lộ ảnh)' },
] as const;

export type ZTTeamStockBannerStyleId =
  | (typeof ZTTEAM_STOCK_BANNER_STYLES)[number]['id']
  | 'none'
  | 'auto';

function ztteam_hashString(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

export function ztteam_resolveStockCardTheme(preferred?: string | null, seed = 'ztteam'): ZTTeamStockCardTheme {
  if (preferred && preferred !== 'auto') {
    const exact = ZTTEAM_STOCK_CARD_THEMES.find((t) => t.id === preferred);
    if (exact) return exact;
  }
  const idx = ztteam_hashString(seed) % ZTTEAM_STOCK_CARD_THEMES.length;
  return ZTTEAM_STOCK_CARD_THEMES[idx];
}

export function ztteam_resolveStockBannerStyle(preferred?: string | null, seed = 'ztteam'): string {
  if (preferred && preferred !== 'auto') {
    if (preferred === 'none') return 'none';
    const exact = ZTTEAM_STOCK_BANNER_STYLES.find((b) => b.id === preferred);
    if (exact) return exact.id;
  }
  // Chế độ auto: ~20% sạch không banner (giống mẫu 1) và ~80% luân phiên 8 mẫu banner gọn
  const h = ztteam_hashString(seed + ':banner');
  if (h % 5 === 0) return 'none';
  return ZTTEAM_STOCK_BANNER_STYLES[h % ZTTEAM_STOCK_BANNER_STYLES.length].id;
}

function ztteam_escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Xây dựng HTML overlay trong suốt 1080x1920 cho Stock Video Story Card (920x1560 tại x=80, y=120)
 * Giữ khung gọn để lộ nhiều video stock chuyển động ở cả 4 cạnh và hiển thị 8 mẫu Banner Headline gọn đẹp.
 */
export function ztteam_buildStockStoryHtml(params: {
  theme: ZTTeamStockCardTheme;
  bannerStyle: string;
  kicker?: string;
  headline?: string;
  paragraphs: string[];
  fontSize: number;
  lineHeight: number;
  paragraphGap: number;
}): string {
  const { theme, bannerStyle, kicker, headline, paragraphs, fontSize, lineHeight, paragraphGap } = params;
  const safeKicker = ztteam_escapeHtml((kicker || '').trim().toUpperCase());
  const safeHeadline = ztteam_escapeHtml((headline || '').trim().toUpperCase());
  const showBanner = bannerStyle !== 'none' && safeHeadline.length > 0;

  let bannerMarkup = '';
  if (showBanner) {
    switch (bannerStyle) {
      case 'gold_tape':
        bannerMarkup = `
          <div class="banner-wrap banner-gold-tape">
            ${safeKicker ? `<div class="bt-kicker">${safeKicker}</div>` : ''}
            <div class="bt-main">${safeHeadline}</div>
          </div>`;
        break;
      case 'navy_ribbon':
        bannerMarkup = `
          <div class="banner-wrap banner-navy-ribbon">
            ${safeKicker ? `<div class="bn-kicker">${safeKicker}</div>` : ''}
            <div class="bn-main">${safeHeadline}</div>
          </div>`;
        break;
      case 'vintage_stamp':
        bannerMarkup = `
          <div class="banner-wrap banner-vintage-stamp">
            ${safeKicker ? `<div class="bv-kicker">${safeKicker}</div>` : ''}
            <div class="bv-main">${safeHeadline}</div>
          </div>`;
        break;
      case 'emerald_intel':
        bannerMarkup = `
          <div class="banner-wrap banner-emerald-intel">
            ${safeKicker ? `<div class="be-kicker">${safeKicker}</div>` : ''}
            <div class="be-main">${safeHeadline}</div>
          </div>`;
        break;
      case 'cinema_lower_third':
        bannerMarkup = `
          <div class="banner-wrap banner-cinema-lt">
            <div class="bc-pillar"></div>
            <div class="bc-body">
              ${safeKicker ? `<div class="bc-kicker">${safeKicker}</div>` : ''}
              <div class="bc-main">${safeHeadline}</div>
            </div>
          </div>`;
        break;
      case 'bronze_chronicle':
        bannerMarkup = `
          <div class="banner-wrap banner-bronze-chronicle">
            ${safeKicker ? `<div class="bb-kicker">${safeKicker}</div>` : ''}
            <div class="bb-main">${safeHeadline}</div>
          </div>`;
        break;
      case 'clean_minimal':
        bannerMarkup = `
          <div class="banner-scrim-only">
            ${safeKicker ? `<div class="bm-kicker">${safeKicker}</div>` : ''}
            <div class="bm-main">${safeHeadline}</div>
          </div>`;
        break;
      case 'classic_breaking':
      default:
        bannerMarkup = `
          <div class="banner-wrap banner-classic-breaking">
            ${safeKicker ? `<div class="bk-kicker">${safeKicker}</div>` : ''}
            <div class="bk-main">${safeHeadline}</div>
          </div>`;
        break;
    }
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&family=Montserrat:wght@600;700;800;900&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1080px;
      height: 1920px;
      background: transparent;
      font-family: 'Montserrat', sans-serif !important;
      overflow: hidden;
      position: relative;
    }

    /** THẺ STORY CARD GỌN 920x1560 TẠI (80, 120) -> LỘ NHIỀU VIDEO STOCK 4 CẠNH (L/R=80px, T=120px, B=240px) */
    .story-card-shell {
      position: absolute;
      top: 120px;
      left: 80px;
      width: 920px;
      height: 1560px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65), 0 0 0 2px ${theme.cardBorder};
      border-bottom-left-radius: 16px;
      border-bottom-right-radius: 16px;
      overflow: hidden;
      background: transparent;
    }

    /** CỬA SỔ ẢNH LỊCH SỬ TRONG SUỐT 920x560 (ĐỂ LỘ ẢNH KEN BURNS TỪ FFMPEG BÊN DƯỚI) */
    .photo-window {
      position: relative;
      width: 920px;
      height: 560px;
      background: transparent;
      overflow: hidden;
    }

    /** VÙNG NỘI DUNG VĂN BẢN EDITORIAL 920x1000 */
    .text-panel {
      position: relative;
      width: 920px;
      height: 1000px;
      background: ${theme.panelBg};
      padding: 36px 44px 36px 44px;
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      overflow: hidden;
    }

    .story-body {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: ${paragraphGap}px;
      overflow-wrap: anywhere;
    }

    .story-p {
      font-family: 'Montserrat', sans-serif;
      font-size: ${fontSize}px;
      font-weight: 700;
      line-height: ${lineHeight};
      color: ${theme.textColor};
      text-align: left;
      letter-spacing: -0.25px;
      ${theme.isLight ? '' : 'text-shadow: 0 1px 4px rgba(0, 0, 0, 0.35);'}
    }

    .hl {
      color: ${theme.highlightColor} !important;
      font-weight: 800;
    }

    /* =====================================================================
     * 8 MẪU COMPACT BANNER HEADLINE (CAO CHỈ ~68-96px, GIỮ >83% ẢNH THOÁNG)
     * ===================================================================== */
    .banner-wrap {
      position: absolute;
      left: 16px;
      right: 16px;
      bottom: 14px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      pointer-events: none;
    }

    /* 1. Classic Breaking (Nhỏ gọn hơn mẫu 2: kicker vàng + thanh đỏ đậm chữ trắng) */
    .banner-classic-breaking .bk-kicker {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 25px;
      font-weight: 900;
      letter-spacing: 0.6px;
      line-height: 1.05;
      color: #FACC15;
      background: rgba(8, 12, 18, 0.88);
      padding: 4px 12px 3px 12px;
      border-top-left-radius: 4px;
      border-top-right-radius: 4px;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
      max-width: 100%;
    }
    .banner-classic-breaking .bk-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 42px;
      font-weight: 900;
      letter-spacing: 0.4px;
      line-height: 1.04;
      color: #FFFFFF;
      background: #C81E1E;
      padding: 5px 15px 6px 15px;
      border-radius: 0 4px 4px 4px;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.55);
      max-width: 100%;
    }

    /* 2. Gold Archive Tape */
    .banner-gold-tape .bt-kicker {
      font-family: 'Montserrat', sans-serif;
      font-size: 17px;
      font-weight: 800;
      letter-spacing: 1px;
      color: #FACC15;
      background: #111827;
      padding: 3px 10px;
      border-left: 5px solid #B91C1C;
    }
    .banner-gold-tape .bt-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 38px;
      font-weight: 900;
      line-height: 1.05;
      color: #0F172A;
      background: #EAB308;
      padding: 5px 14px;
      border-left: 5px solid #B91C1C;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.5);
    }

    /* 3. Navy Ribbon */
    .banner-navy-ribbon {
      background: rgba(11, 36, 71, 0.94);
      padding: 8px 16px 9px 16px;
      border-left: 6px solid #FACC15;
      border-bottom: 3px solid #FACC15;
      border-radius: 4px;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
      max-width: calc(100% - 32px);
      right: auto;
    }
    .banner-navy-ribbon .bn-kicker {
      font-family: 'Montserrat', sans-serif;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 1.1px;
      color: #FACC15;
      margin-bottom: 2px;
    }
    .banner-navy-ribbon .bn-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 38px;
      font-weight: 800;
      line-height: 1.04;
      color: #FFFFFF;
      letter-spacing: 0.4px;
    }

    /* 4. Vintage Newspaper Stamp */
    .banner-vintage-stamp .bv-kicker {
      font-family: 'Montserrat', sans-serif;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 1px;
      color: #FFFBEB;
      background: #991B1B;
      padding: 3px 10px;
    }
    .banner-vintage-stamp .bv-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 37px;
      font-weight: 900;
      line-height: 1.05;
      color: #111827;
      background: #FEF3C7;
      padding: 5px 14px;
      border: 2px solid #92400E;
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.45);
    }

    /* 5. Declassified Emerald Intel */
    .banner-emerald-intel {
      background: rgba(6, 78, 59, 0.94);
      padding: 7px 15px 8px 15px;
      border-left: 6px solid #FBBF24;
      border-top: 1px solid rgba(251, 191, 36, 0.45);
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
      right: auto;
      max-width: calc(100% - 32px);
    }
    .banner-emerald-intel .be-kicker {
      font-family: 'Montserrat', sans-serif;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 1.4px;
      color: #FCD34D;
      margin-bottom: 2px;
    }
    .banner-emerald-intel .be-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 37px;
      font-weight: 800;
      line-height: 1.04;
      color: #F8FAFC;
      letter-spacing: 0.4px;
    }

    /* 6. Cinema Lower-Third */
    .banner-cinema-lt {
      flex-direction: row;
      align-items: stretch;
      background: rgba(9, 14, 23, 0.86);
      border-radius: 6px;
      overflow: hidden;
      box-shadow: 0 8px 22px rgba(0, 0, 0, 0.58);
      right: auto;
      max-width: calc(100% - 32px);
    }
    .banner-cinema-lt .bc-pillar {
      width: 8px;
      background: #DC2626;
      flex-shrink: 0;
    }
    .banner-cinema-lt .bc-body {
      padding: 7px 16px 8px 14px;
      display: flex;
      flex-direction: column;
    }
    .banner-cinema-lt .bc-kicker {
      font-family: 'Montserrat', sans-serif;
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 0.9px;
      color: #FACC15;
      margin-bottom: 2px;
    }
    .banner-cinema-lt .bc-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 37px;
      font-weight: 800;
      line-height: 1.04;
      color: #FFFFFF;
    }

    /* 7. Antique Bronze Chronicle */
    .banner-bronze-chronicle {
      background: rgba(69, 32, 11, 0.94);
      padding: 7px 16px 8px 16px;
      border-top: 2px solid #FCD34D;
      border-bottom: 2px solid #FCD34D;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);
      right: auto;
      max-width: calc(100% - 32px);
    }
    .banner-bronze-chronicle .bb-kicker {
      font-family: 'Montserrat', sans-serif;
      font-size: 15px;
      font-weight: 800;
      letter-spacing: 1.3px;
      color: #FCD34D;
      margin-bottom: 2px;
    }
    .banner-bronze-chronicle .bb-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 37px;
      font-weight: 800;
      line-height: 1.04;
      color: #FEFCE8;
    }

    /* 8. Clean Editorial Scrim (Tối giản lộ ảnh tối đa) */
    .banner-scrim-only {
      position: absolute;
      left: 0;
      right: 0;
      bottom: 0;
      padding: 28px 22px 14px 22px;
      background: linear-gradient(180deg, rgba(0, 0, 0, 0) 0%, rgba(0, 0, 0, 0.72) 55%, rgba(0, 0, 0, 0.88) 100%);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
    }
    .banner-scrim-only .bm-kicker {
      font-family: 'Montserrat', sans-serif;
      font-size: 17px;
      font-weight: 800;
      letter-spacing: 1.1px;
      color: #FACC15;
      text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
      margin-bottom: 2px;
    }
    .banner-scrim-only .bm-main {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 38px;
      font-weight: 900;
      line-height: 1.04;
      color: #FFFFFF;
      text-shadow: 0 3px 10px rgba(0, 0, 0, 0.95);
    }

    /** PHÂN LỚP HIỆN CHỮ THEO NHỊP ĐỌC */
    body.stage-0 .stage-1-el,
    body.stage-0 .stage-2-el {
      visibility: hidden !important;
    }

    body.stage-1 .story-card-shell {
      box-shadow: none !important;
    }
    body.stage-1 .photo-window,
    body.stage-1 .stage-0-el,
    body.stage-1 .stage-2-el {
      visibility: hidden !important;
    }
    body.stage-1 .text-panel {
      background: transparent !important;
    }

    body.stage-2 .story-card-shell {
      box-shadow: none !important;
    }
    body.stage-2 .photo-window,
    body.stage-2 .stage-0-el,
    body.stage-2 .stage-1-el {
      visibility: hidden !important;
    }
    body.stage-2 .text-panel {
      background: transparent !important;
    }
  </style>
</head>
<body>
  <div class="story-card-shell">
    <div class="photo-window">
      ${bannerMarkup}
    </div>
    <div class="text-panel">
      <div class="story-body">
        ${paragraphs.map((p, idx) => {
          const stageCls = idx === 0 ? 'stage-0-el' : (idx === 1 ? 'stage-1-el' : 'stage-2-el');
          return `<p class="story-p ${stageCls}">${p}</p>`;
        }).join('\n        ')}
      </div>
    </div>
  </div>
</body>
</html>`;
}

@Injectable()
export class ZTTeamHookVideoService {
  private readonly logger = new Logger('ZTTeamHookVideoService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiService: ZTTeamAIService,
    private readonly bgmService: ZTTeamBgmService,
    private readonly stockVideoService: ZTTeamStockVideoService,
    private readonly telegramService: TelegramService,
    private readonly eventEmitter: EventEmitter2,
  ) { }

  /**
   * ZTTeam Concurrency Queue: Đảm bảo tối đa 1 video render tại một thời điểm
   * Ngăn chặn tình trạng nhiều tiến trình FFmpeg chạy đồng thời làm quá tải CPU/RAM trên VPS
   */
  private renderQueuePromise: Promise<any> = Promise.resolve();
  private queueLength = 0;

  private async ztteam_getAudioSlice(audioPath: string, duration: number) {
    const totalDuration = await new Promise<number>((resolve) => {
      execFile('ffprobe', [
        '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audioPath,
      ], { timeout: 10000 }, (error, stdout) => {
        const seconds = Number(stdout.trim());
        resolve(!error && Number.isFinite(seconds) ? seconds : 0);
      });
    });
    const maxStart = Math.max(0, totalDuration - duration - 0.25);
    return {
      startSec: Math.floor(Math.random() * maxStart * 100) / 100,
      loopArg: totalDuration < duration + 0.25 ? '-stream_loop -1 ' : '',
    };
  }

  async ztteam_renderHookVideo(
    imageId: string,
    options?: {
      bgmFilename?: string;
      forceRegenHook?: boolean;
      videoEngine?: string;
      stockCardTheme?: string;
      stockBannerStyle?: string;
    }
  ): Promise<{ success: boolean; videoUrl?: string; error?: string }> {
    this.queueLength++;
    this.logger.log(`[HookVideoQueue] Nhận yêu cầu render video cho bài ${imageId} (Đang chờ trong hàng đợi: ${this.queueLength})`);

    const runJob = async () => {
      try {
        return await this.executeRenderHookVideo(imageId, options);
      } finally {
        this.queueLength--;
      }
    };

    const nextPromise = this.renderQueuePromise.then(runJob, runJob);
    this.renderQueuePromise = nextPromise.catch(() => {});
    return nextPromise;
  }

  /**
   * Thực thi render video thực tế (chạy đơn luồng thông qua hàng đợi tuần tự)
   */
  private async executeRenderHookVideo(
    imageId: string,
    options?: {
      bgmFilename?: string;
      forceRegenHook?: boolean;
      videoEngine?: string;
      stockCardTheme?: string;
      stockBannerStyle?: string;
    }
  ): Promise<{ success: boolean; videoUrl?: string; error?: string }> {
    this.logger.log(`===== START HOOK/TEXT/STOCK STORY VIDEO RENDER: image=${imageId} =====`);

    const imageRecord = await this.prisma.ztteam_images.findUnique({
      where: { id: imageId },
      include: { page: true },
    });

    if (!imageRecord) {
      throw new Error(`Không tìm thấy bài viết ${imageId}`);
    }

    /** ZTTeam: Người dùng yêu cầu chỉ render bài CHƯA ĐĂNG, bài đã đăng rồi bỏ qua để tiết kiệm tài nguyên */
    if (imageRecord.is_posted && !options?.forceRegenHook) {
      this.logger.log(`Bài viết ${imageId} đã đăng lên Fanpage (is_posted = true), bỏ qua không render video.`);
      return { success: true, videoUrl: imageRecord.video_url || undefined };
    }

    /** Cập nhật trạng thái đang xử lý */
    await this.prisma.ztteam_images.update({
      where: { id: imageId },
      data: { video_status: 'PENDING', error_log: null },
    });
    this.eventEmitter.emit('image.updated', { id: imageId, video_status: 'PENDING' });

    const tempDir = path.join(ztteam_getImagesPath(imageId), 'temp_hook_render');
    if (!fs.existsSync(tempDir)) {
      fs.mkdirSync(tempDir, { recursive: true });
    }

    let browser: any = null;

    try {
      const engine = options?.videoEngine || (imageRecord.page as any)?.video_engine || 'hook_image';

      /** 1. Chuẩn bị ảnh nguồn (đối với hook_image thì bắt buộc, text_story có thể linh hoạt) */
      const localImageCandidates = [
        path.join(ztteam_getImagesPath(imageId), 'output.png'),
        imageRecord.image_url ? path.join(process.cwd(), imageRecord.image_url.replace(/^\//, '')) : '',
        path.join(ztteam_getImagesPath(imageId), 'original.png'),
        path.join(ztteam_getSourceOriginalsPath(), `${imageRecord.wp_post_id}.jpg`),
      ].filter(p => p && fs.existsSync(p));

      let sourceImagePath = localImageCandidates[0];
      if (!sourceImagePath && imageRecord.wp_post_url) {
        try {
          const res = await axios.get(imageRecord.wp_post_url, {
            timeout: 8000,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
          });
          const cheerio = require('cheerio');
          const $ = cheerio.load(res.data);
          const ogImg = $('meta[property="og:image"]').attr('content') || $('meta[name="twitter:image"]').attr('content');
          if (ogImg) {
            const targetDir = ztteam_getImagesPath(imageId);
            fs.mkdirSync(targetDir, { recursive: true });
            const downloadedPath = path.join(targetDir, 'output.png');
            const imgRes = await axios.get(ogImg, { responseType: 'arraybuffer', timeout: 10000 });
            fs.writeFileSync(downloadedPath, Buffer.from(imgRes.data));
            sourceImagePath = downloadedPath;
            this.logger.log(`[HookVideo] Đã tự động tải ảnh gốc từ ${ogImg} cho bài ${imageId}`);
          }
        } catch (e: any) {
          this.logger.warn(`Không thể tự động tải ảnh gốc từ ${imageRecord.wp_post_url}: ${e?.message || e}`);
        }
      }

      if (!sourceImagePath && engine !== 'text_story') {
        throw new Error('Không tìm thấy file ảnh gốc để render video');
      }

      /** 2. Chuẩn bị thông tin Fanpage */
      const pageName = imageRecord.page?.name || 'ZTTeam Daily Story';
      let pageAvatarDataUri = '';
      if (imageRecord.page?.avatar) {
        try {
          if (imageRecord.page.avatar.startsWith('data:image')) {
            pageAvatarDataUri = imageRecord.page.avatar;
          } else if (imageRecord.page.avatar.startsWith('http://') || imageRecord.page.avatar.startsWith('https://')) {
            /** Tải ảnh avatar từ URL (Facebook Graph API) và chuyển thành Base64 Data URI */
            const res = await axios.get(imageRecord.page.avatar, {
              responseType: 'arraybuffer',
              timeout: 8000,
              maxRedirects: 5,
              headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              },
            });
            const mimeType = res.headers['content-type'] || 'image/jpeg';
            const b64 = Buffer.from(res.data).toString('base64');
            pageAvatarDataUri = `data:${mimeType};base64,${b64}`;
          } else {
            const avatarLocal = path.join(process.cwd(), imageRecord.page.avatar.replace(/^\//, ''));
            if (fs.existsSync(avatarLocal)) {
              const avb64 = fs.readFileSync(avatarLocal).toString('base64');
              pageAvatarDataUri = `data:image/png;base64,${avb64}`;
            }
          }
        } catch (e: any) {
          this.logger.warn(`Không thể nạp avatar cho Fanpage "${pageName}": ${e?.message || e}`);
        }
      }

      /** =========================================================================
       * NHÁNH 0: ĐỊNH DẠNG STOCK STORY REEL (VIDEO STOCK NỀN CHUYỂN ĐỘNG + STORY CARD GỌN + 8 MẪU BANNER HEADLINE)
       * ========================================================================= */
      if (engine === 'stock_story') {
        const pageKey = imageRecord.page?.id || imageRecord.page?.name || imageRecord.page_id || 'ztteam_stock';
        const seed = `${pageKey}:${imageId}`;
        const preferredTheme = options?.stockCardTheme || (imageRecord.page as any)?.stock_card_theme || 'auto';
        const preferredBanner = options?.stockBannerStyle || (imageRecord.page as any)?.stock_banner_style || 'auto';

        const cardTheme = ztteam_resolveStockCardTheme(preferredTheme, seed);
        const bannerStyle = ztteam_resolveStockBannerStyle(preferredBanner, seed);
        this.logger.log(
          `[Stock Story Reel] Page "${pageName}" -> Theme: ${cardTheme.id}, Banner: ${bannerStyle}`,
        );

        const rawStory = imageRecord.ai_caption || imageRecord.wp_post_title || '';
        const aiResult = await this.aiService.ztteam_generateReelHookStory(
          imageRecord.wp_post_title || 'Compelling History Story',
          rawStory,
        );
        const paragraphs: string[] =
          Array.isArray(aiResult.paragraphs) && aiResult.paragraphs.length > 0
            ? aiResult.paragraphs
            : [aiResult.hookHtml];

        let bannerKicker = '';
        let bannerHeadline = '';
        if (bannerStyle !== 'none') {
          const bannerData = await this.aiService.ztteam_generateCompactBannerHeadline(
            imageRecord.wp_post_title || '',
            rawStory,
          );
          bannerKicker = bannerData.kicker;
          bannerHeadline = bannerData.headline;
        }

        const plainText = (aiResult.hookHtml || paragraphs.join(' ')).replace(/<[^>]*>?/gm, '');
        const wordCount = Math.max(20, plainText.trim().split(/\s+/).length);

        let fontSize = 35;
        let lineHeight = 1.38;
        let paragraphGap = 20;
        if (wordCount <= 65) {
          fontSize = 38;
          lineHeight = 1.42;
          paragraphGap = 22;
        } else if (wordCount > 95) {
          fontSize = 31;
          lineHeight = 1.34;
          paragraphGap = 16;
        }

        const htmlContent = ztteam_buildStockStoryHtml({
          theme: cardTheme,
          bannerStyle,
          kicker: bannerKicker,
          headline: bannerHeadline,
          paragraphs,
          fontSize,
          lineHeight,
          paragraphGap,
        });

        browser = await puppeteer.launch({
          headless: true,
          executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-breakpad',
            '--disable-software-rasterizer',
            '--disable-background-networking',
          ],
        });
        const page = await browser.newPage();
        await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
        await page.setContent(htmlContent, { waitUntil: 'load' });
        await page.evaluateHandle('document.fonts.ready');
        await page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>('.text-panel');
          const body = document.querySelector<HTMLElement>('.story-body');
          if (!panel || !body) return;
          const ps = Array.from(body.querySelectorAll<HTMLElement>('.story-p'));
          if (!ps.length) return;
          const available = panel.clientHeight - 72;
          let fsPx = parseFloat(getComputedStyle(ps[0]).fontSize);
          while (body.scrollHeight > available && fsPx > 24) {
            fsPx -= 1;
            ps.forEach((p) => { p.style.fontSize = `${fsPx}px`; });
          }
        });

        const hasStage1 = paragraphs.length >= 2;
        const hasStage2 = paragraphs.length >= 3;

        const stage0PngPath = path.join(tempDir, 'stock_story_stage0.png');
        const stage1PngPath = path.join(tempDir, 'stock_story_stage1.png');
        const stage2PngPath = path.join(tempDir, 'stock_story_stage2.png');

        await page.evaluate(() => { document.body.className = 'stage-0'; });
        await page.screenshot({ path: stage0PngPath, omitBackground: true, type: 'png' });

        if (hasStage1) {
          await page.evaluate(() => { document.body.className = 'stage-1'; });
          await page.screenshot({ path: stage1PngPath, omitBackground: true, type: 'png' });
        }
        if (hasStage2) {
          await page.evaluate(() => { document.body.className = 'stage-2'; });
          await page.screenshot({ path: stage2PngPath, omitBackground: true, type: 'png' });
        }

        await browser.close();
        browser = null;

        if (!fs.existsSync(stage0PngPath)) {
          throw new Error('Lỗi Puppeteer: Không thể xuất lớp overlay cho Stock Story Reel.');
        }

        const preferredBgm = options?.bgmFilename || imageRecord.page?.default_bgm || null;
        const audioPath = this.bgmService.ztteam_resolveBgmPath(preferredBgm);
        const stockVideoPath = await this.stockVideoService.ztteam_resolveStockVideoPath();

        const videosDir = ztteam_getVideosPath();
        if (!fs.existsSync(videosDir)) {
          fs.mkdirSync(videosDir, { recursive: true });
        }

        const timestamp = Date.now();
        const outputFilename = `stock_story_reel_${imageId}_${timestamp}.mp4`;
        const outputVideoPath = path.join(videosDir, outputFilename);

        const duration = Math.min(22, Math.max(12, Math.ceil(wordCount / 5.2)));
        const { startSec, loopArg } = await this.ztteam_getAudioSlice(audioPath, duration);

        const motionVariant = Math.floor(Math.random() * 4);
        const frames = duration * 30;
        const progress = `on/${frames - 1}`;
        const zoom = [
          `1+0.12*${progress}`,
          `1.12-0.12*${progress}`,
          `1.10+0.05*${progress}`,
          `1.10+0.05*${progress}`,
        ][motionVariant];
        const pan = ['0.5', '0.5', progress, `(1-${progress})`][motionVariant];
        const kenBurnsFilter = `zoompan=z='${zoom}':x='(iw-iw/zoom)*${pan}':y='(ih-ih/zoom)/2':d=${frames}:s=920x560:fps=30`;

        const stage1At = Number((duration * 0.22).toFixed(2));
        const stage2At = Number((duration * 0.48).toFixed(2));
        const barColorHex = cardTheme.barColor.replace('#', '0x');

        const inputArgs: string[] = [];
        const filterParts: string[] = [];
        let nextIdx = 0;

        if (stockVideoPath && fs.existsSync(stockVideoPath)) {
          const stockMeta = await this.stockVideoService.ztteam_probeVideoMeta(stockVideoPath);
          const stockHasRoom = stockMeta.duration > duration + 1.5;
          const stockStartSec = stockHasRoom
            ? Math.floor(Math.random() * Math.max(0, stockMeta.duration - duration - 1.2) * 100) / 100
            : 0;
          const stockLoopArg = stockHasRoom ? '' : '-stream_loop -1 ';
          const hflip = Math.random() < 0.5 ? ',hflip' : '';

          inputArgs.push(`${stockLoopArg}-ss ${stockStartSec} -t ${duration + 1} -i "${stockVideoPath}"`);
          const stockIdx = nextIdx++;
          filterParts.push(
            `[${stockIdx}:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30${hflip},eq=contrast=1.04:saturation=1.12:brightness=0.01,setsar=1[bg]`,
          );
        } else {
          this.logger.warn('[Stock Story Reel] Không có video stock local, sử dụng nền tối dự phòng.');
          filterParts.push(`color=c=0x071626:s=1080x1920:r=30:d=${duration}[bg]`);
        }

        inputArgs.push(`-i "${sourceImagePath}"`);
        const photoIdx = nextIdx++;

        inputArgs.push(`-loop 1 -framerate 30 -t ${duration} -i "${stage0PngPath}"`);
        const stage0Idx = nextIdx++;

        let stage1Idx = -1;
        let stage2Idx = -1;
        if (hasStage1) {
          inputArgs.push(`-loop 1 -framerate 30 -t ${duration} -i "${stage1PngPath}"`);
          stage1Idx = nextIdx++;
        }
        if (hasStage2) {
          inputArgs.push(`-loop 1 -framerate 30 -t ${duration} -i "${stage2PngPath}"`);
          stage2Idx = nextIdx++;
        }

        inputArgs.push(`${loopArg}-ss ${startSec} -t ${duration + 1} -i "${audioPath}"`);
        const audioIdx = nextIdx;

        filterParts.push(
          `[${photoIdx}:v]eq=contrast=1.06:saturation=1.10:brightness=0.01,unsharp=5:5:0.4:5:5:0.0,scale=1840:1120:force_original_aspect_ratio=increase,crop=1840:1120,${kenBurnsFilter}[photo]`,
        );
        filterParts.push(`[bg][photo]overlay=80:120:shortest=1[with_photo]`);
        filterParts.push(`[with_photo][${stage0Idx}:v]overlay=0:0[s0]`);

        let lastVideoLabel = 's0';
        if (hasStage1 && stage1Idx >= 0) {
          filterParts.push(`[${stage1Idx}:v]format=rgba,fade=t=in:st=${stage1At}:d=0.45:alpha=1[p1]`);
          filterParts.push(`[${lastVideoLabel}][p1]overlay=0:0:enable='gte(t,${stage1At})'[s1]`);
          lastVideoLabel = 's1';
        }
        if (hasStage2 && stage2Idx >= 0) {
          filterParts.push(`[${stage2Idx}:v]format=rgba,fade=t=in:st=${stage2At}:d=0.45:alpha=1[p2]`);
          filterParts.push(`[${lastVideoLabel}][p2]overlay=0:0:enable='gte(t,${stage2At})'[s2]`);
          lastVideoLabel = 's2';
        }

        /** Thanh tiến trình mảnh 920x5 kẹp chặt trong chiều rộng thẻ (x=80..1000, y=677), không tràn ra video stock */
        filterParts.push(`color=c=black@0.0:s=920x5:r=30:d=${duration},format=rgba[bar_track]`);
        filterParts.push(`color=c=${barColorHex}:s=920x5:r=30:d=${duration}[bar_fill]`);
        filterParts.push(`[bar_track][bar_fill]overlay=x='-920+920*t/${duration}':y=0:shortest=1[bar_clipped]`);
        filterParts.push(`[${lastVideoLabel}][bar_clipped]overlay=x=80:y=677:shortest=1[vout]`);

        filterParts.push(
          `[${audioIdx}:a]atrim=duration=${duration},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.45,afade=t=out:st=${(duration - 1.5).toFixed(2)}:d=1.5,volume=0.88[aout]`,
        );

        const ffmpegCmd = `ffmpeg -y -filter_complex_threads 2 ${inputArgs.join(' ')} -filter_complex "${filterParts.join(';')}" -map "[vout]" -map "[aout]" -c:v libx264 -threads 2 -profile:v high -level 4.1 -crf 19 -preset faster -pix_fmt yuv420p -r 30 -maxrate 10M -bufsize 20M -movflags +faststart -c:a aac -b:a 192k -t ${duration} "${outputVideoPath}"`;

        await new Promise<void>((resolve, reject) => {
          exec(ffmpegCmd, { maxBuffer: 1024 * 1024 * 30, timeout: 240000 }, (error, stdout, stderr) => {
            if (error) {
              const cleanStderr = (stderr || error.message || '').trim();
              const lines = cleanStderr
                .split('\n')
                .map((l) => l.trim())
                .filter(
                  (l) =>
                    l.length > 0 &&
                    !l.startsWith('ffmpeg version') &&
                    !l.startsWith('built with') &&
                    !l.startsWith('configuration:'),
                );
              const actualError = lines.slice(-3).join(' | ') || error.message;
              this.logger.error(`FFmpeg stock story render error: ${error.message}\n${cleanStderr}`);
              reject(new Error(actualError));
            } else {
              this.logger.log(
                `FFmpeg stock story completed (${duration}s, theme=${cardTheme.id}, banner=${bannerStyle}): ${outputFilename}`,
              );
              resolve();
            }
          });
        });

        const videoUrl = `/storage/videos/${outputFilename}`;

        const updated = await this.prisma.ztteam_images.update({
          where: { id: imageId },
          data: {
            video_url: videoUrl,
            video_status: 'COMPLETED',
            video_engine: 'stock_story',
            video_created_at: new Date(),
            error_log: null,
          },
        });

        this.eventEmitter.emit('image.updated', updated);

        try {
          if (fs.existsSync(stage0PngPath)) fs.unlinkSync(stage0PngPath);
          if (fs.existsSync(stage1PngPath)) fs.unlinkSync(stage1PngPath);
          if (fs.existsSync(stage2PngPath)) fs.unlinkSync(stage2PngPath);
        } catch {
          // ignore
        }

        return { success: true, videoUrl };
      }

      /** =========================================================================
       * NHÁNH 1: ĐỊNH DẠNG TEXT STORY REEL (FROSTED GLASS CARD 9:16, ĐÁY CHỪA 10%)
       * ========================================================================= */
      if (engine === 'text_story') {
        const pageKey = imageRecord.page?.id || imageRecord.page?.name || imageRecord.page_id || 'ztteam_story';
        const theme = ztteam_getTextStoryTheme(pageKey);
        this.logger.log(`[Text Story Reel] Fanpage "${pageName}" sử dụng bộ theme: ${theme.name}`);

        const rawStory = imageRecord.ai_caption || imageRecord.wp_post_title || '';
        const storyData = await this.aiService.ztteam_generateTextStoryCardContent(
          imageRecord.wp_post_title || 'Compelling Story',
          rawStory
        );

        const wordCount = storyData.plainText.trim().split(/\s+/).length;
        let fontSize = 33.5;
        let lineHeight = 1.28;
        let pGap = 14;

        if (wordCount < 230) {
          fontSize = 35.5;
          lineHeight = 1.32;
          pGap = 16;
        } else if (wordCount > 290) {
          fontSize = 31.5;
          lineHeight = 1.24;
          pGap = 12;
        }

        const backgroundPhoto = sourceImagePath
          ? await sharp(sourceImagePath).rotate().resize(600, 1066, { fit: 'cover' }).jpeg().toBuffer()
            .then((buffer) => `url(data:image/jpeg;base64,${buffer.toString('base64')})`)
            .catch(() => '')
          : '';
        const splitIndex = Math.max(1, Math.ceil(storyData.paragraphs.length / 2));

        const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,500;0,600;0,700;0,800;1,700&family=Montserrat:ital,wght@0,600;0,700;0,800&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1080px;
      height: 1920px;
      background: #020509;
      font-family: 'Barlow Condensed', sans-serif !important;
      color: #ffffff;
      overflow: hidden;
      position: relative;
    }

    /** NỀN TỐI SÂU DARK SEAMLESS ĐA LỚP GRADIENT */
    .bg-canvas {
      position: absolute;
      top: 0;
      left: 0;
      width: 1080px;
      height: 1920px;
      background: ${backgroundPhoto
        ? `linear-gradient(180deg, rgba(2, 5, 9, 0.35), rgba(2, 5, 9, 0.82)), ${backgroundPhoto} center / cover`
        : theme.bgGradient};
      z-index: 1;
    }

    /** QUẦNG SÁNG AURA 1 */
    .aura-1 {
      position: absolute;
      top: 60px;
      right: -80px;
      width: 820px;
      height: 820px;
      background: radial-gradient(circle, ${theme.aura1} 0%, transparent 70%);
      filter: blur(100px);
      z-index: 2;
      pointer-events: none;
    }

    /** QUẦNG SÁNG AURA 2 */
    .aura-2 {
      position: absolute;
      top: 600px;
      left: -140px;
      width: 800px;
      height: 800px;
      background: radial-gradient(circle, ${theme.aura2} 0%, transparent 70%);
      filter: blur(95px);
      z-index: 2;
      pointer-events: none;
    }

    /** QUẦNG SÁNG AURA 3 */
    .aura-3 {
      position: absolute;
      bottom: 80px;
      right: -100px;
      width: 840px;
      height: 840px;
      background: radial-gradient(circle, ${theme.aura3} 0%, transparent 70%);
      filter: blur(105px);
      z-index: 2;
      pointer-events: none;
    }

    /** HỌA TIẾT HẠT SÂU CINEMATIC */
    .noise-grid {
      position: absolute;
      top: 0;
      left: 0;
      width: 1080px;
      height: 1920px;
      background-image: radial-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px);
      background-size: 30px 30px;
      z-index: 3;
      pointer-events: none;
    }

    /** CỤM FANPAGE HEADER NẰM TRONG REELS SAFE ZONE (CHỪA LỀ PHẢI 150px TRÁNH NÚT REELS) */
    .external-header {
      position: absolute;
      top: 68px;
      left: 52px;
      width: 874px;
      display: flex;
      align-items: center;
      gap: 16px;
      z-index: 10;
    }

    .avatar-wrapper {
      position: relative;
      width: 72px;
      height: 72px;
      flex-shrink: 0;
    }

    .page-avatar {
      width: 72px;
      height: 72px;
      border-radius: 50%;
      border: 2px solid ${theme.hookColor};
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.65);
      object-fit: cover;
    }

    .avatar-fallback {
      width: 72px;
      height: 72px;
      border-radius: 50%;
      border: 2px solid ${theme.hookColor};
      background: linear-gradient(135deg, #0e3e4b 0%, #061622 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 28px;
      font-weight: 800;
      color: #ffffff;
      font-family: 'Montserrat', sans-serif;
    }

    .header-meta {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .page-name-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .page-name-clean {
      font-family: 'Montserrat', sans-serif;
      font-size: 28px;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: -0.3px;
      line-height: 1.15;
    }

    .page-accent-pill {
      width: 48px;
      height: 3px;
      border-radius: 99px;
      background: ${theme.hookColor};
      opacity: 0.85;
    }

    /** THẺ BÀI VIẾT KÍNH MỜ (FROSTED GLASS) CHUẨN REELS SAFE ZONE (CHỪA PHẢI 154px, ĐÁY 285px) */
    .glass-card-wrapper {
      position: absolute;
      top: 160px;
      left: 52px;
      width: 874px;
      height: 1475px;
      z-index: 10;
      overflow: hidden;
    }

    .glass-card {
      width: 100%;
      height: 100%;
      background: ${theme.cardBg};
      backdrop-filter: blur(36px);
      -webkit-backdrop-filter: blur(36px);
      border-radius: 36px;
      border: ${theme.cardBorder};
      box-shadow: ${theme.cardGlow}, inset 0 1px 2px rgba(255, 255, 255, 0.18);
      padding: 36px 40px 30px 40px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .card-top-content {
      display: flex;
      flex-direction: column;
    }

    /** TIÊU ĐỀ MỞ MÀN CÂU CHUYỆN (VÀNG KIM NỔI BẬT) */
    .story-hook {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: 42px;
      font-weight: 700;
      color: ${theme.hookColor};
      line-height: 1.18;
      margin-bottom: 16px;
      letter-spacing: -0.2px;
      text-shadow: 0 0 16px rgba(245, 158, 11, 0.4);
    }

    /** THÂN BÀI VIẾT TYPOGRAPHY BARLOW CONDENSED LẤP KÍN CARD */
    .story-body {
      display: flex;
      flex-direction: column;
      gap: ${pGap}px;
      overflow-wrap: anywhere;
    }

    .story-p {
      font-family: 'Barlow Condensed', sans-serif;
      font-size: ${Math.max(29, fontSize - 1.5)}px;
      font-weight: 600;
      line-height: ${lineHeight};
      color: ${theme.textColor};
      letter-spacing: -0.15px;
      text-shadow: 0 2px 4px rgba(0, 0, 0, 0.75);
    }

    /** TỪ KHÓA ĐẮT GIÁ HIGHLIGHT VÀNG KIM ÁNH SÁNG */
    .hl {
      color: ${theme.hlColor} !important;
      font-weight: 700;
      text-shadow: 0 0 12px rgba(245, 158, 11, 0.45);
    }

    /** CHẾ ĐỘ CHỤP STAGE 0: ẨN NỬA SAU ĐỂ HIỆN DẦN THEO NHỊP ĐỌC */
    body.capture-stage-0 .stage-late {
      visibility: hidden !important;
    }

    /** CHẾ ĐỘ CHỤP STAGE 1: NỀN TRONG SUỐT, CHỈ GIỮ NỬA SAU + CTA */
    body.capture-stage-1 {
      background: transparent !important;
    }
    body.capture-stage-1 .bg-canvas,
    body.capture-stage-1 .aura-1,
    body.capture-stage-1 .aura-2,
    body.capture-stage-1 .aura-3,
    body.capture-stage-1 .noise-grid,
    body.capture-stage-1 .external-header,
    body.capture-stage-1 .stage-early {
      visibility: hidden !important;
    }
    body.capture-stage-1 .glass-card {
      background: transparent !important;
      border-color: transparent !important;
      box-shadow: none !important;
      backdrop-filter: none !important;
      -webkit-backdrop-filter: none !important;
    }
  </style>
</head>
<body>
  <div class="bg-canvas"></div>
  <div class="aura-1"></div>
  <div class="aura-2"></div>
  <div class="aura-3"></div>
  <div class="noise-grid"></div>

  <div class="external-header">
    <div class="avatar-wrapper">
      ${pageAvatarDataUri 
        ? `<img src="${pageAvatarDataUri}" class="page-avatar" />`
        : `<div class="avatar-fallback">${pageName.substring(0, 2).toUpperCase()}</div>`
      }
    </div>
    <div class="header-meta">
      <div class="page-name-row">
        <span class="page-name-clean">${pageName}</span>
      </div>
      <div class="page-accent-pill"></div>
    </div>
  </div>

  <div class="glass-card-wrapper">
    <div class="glass-card">
      <div class="card-top-content">
        <div class="story-hook stage-early">${storyData.hookQuote}</div>
        <div class="story-body">
          ${storyData.paragraphs.map((p, idx) => {
            const cls = idx < splitIndex ? 'story-p stage-early' : 'story-p stage-late';
            return `<p class="${cls}">${p}</p>`;
          }).join('\n          ')}
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

        browser = await puppeteer.launch({
          headless: true,
          executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--disable-breakpad',
            '--disable-software-rasterizer',
            '--disable-background-networking',
          ],
        });
        const page = await browser.newPage();
        await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
        await page.setContent(htmlContent, { waitUntil: 'load' });
        await page.evaluateHandle('document.fonts.ready');
        await page.evaluate(() => {
          const card = document.querySelector<HTMLElement>('.glass-card')!;
          const content = document.querySelector<HTMLElement>('.card-top-content')!;
          const paragraphs = Array.from(content.querySelectorAll<HTMLElement>('.story-p'));
          if (!paragraphs.length) return;
          const available = card.clientHeight - 66;
          let fontSize = parseFloat(getComputedStyle(paragraphs[0]).fontSize);
          while (content.scrollHeight > available && fontSize > 24) {
            fontSize -= 1;
            paragraphs.forEach((paragraph) => { paragraph.style.fontSize = `${fontSize}px`; });
          }
        });

        const stage0PngPath = path.join(tempDir, 'text_story_stage0.png');
        const stage1PngPath = path.join(tempDir, 'text_story_stage1.png');

        /** Stage 0: Nền + Header + Hook + nửa đầu câu chuyện */
        await page.evaluate(() => { document.body.className = 'capture-stage-0'; });
        await page.screenshot({ path: stage0PngPath, omitBackground: false, type: 'png' });

        /** Stage 1: Lớp trong suốt chỉ chứa nửa sau câu chuyện + CTA */
        await page.evaluate(() => { document.body.className = 'capture-stage-1'; });
        await page.screenshot({ path: stage1PngPath, omitBackground: true, type: 'png' });

        await browser.close();
        browser = null;

        if (!fs.existsSync(stage0PngPath) || !fs.existsSync(stage1PngPath)) {
          throw new Error('Lỗi Puppeteer: Không thể xuất các lớp frame Text Story.');
        }

        const preferredBgm = options?.bgmFilename || imageRecord.page?.default_bgm || null;
        const audioPath = this.bgmService.ztteam_resolveBgmPath(preferredBgm);

        const videosDir = ztteam_getVideosPath();
        if (!fs.existsSync(videosDir)) {
          fs.mkdirSync(videosDir, { recursive: true });
        }

        const timestamp = Date.now();
        const outputFilename = `text_story_reel_${imageId}_${timestamp}.mp4`;
        const outputVideoPath = path.join(videosDir, outputFilename);

        const duration = Math.min(60, Math.max(14, Math.ceil(wordCount / 5)));
        const revealAt = Number((duration * 0.38).toFixed(2));
        const { startSec, loopArg } = await this.ztteam_getAudioSlice(audioPath, duration);
        const barColorHex = theme.hookColor.replace('#', '0x');

        const ffmpegCmd = `ffmpeg -y -filter_complex_threads 2 -loop 1 -framerate 30 -t ${duration} -i "${stage0PngPath}" -loop 1 -framerate 30 -t ${duration} -i "${stage1PngPath}" ${loopArg}-ss ${startSec} -t ${duration + 1} -i "${audioPath}" -filter_complex "[1:v]format=rgba,fade=t=in:st=${revealAt}:d=0.55:alpha=1[s1];[0:v][s1]overlay=0:0:enable='gte(t,${revealAt})'[comp];color=c=${barColorHex}:s=1080x6:r=30:d=${duration}[bar];[comp][bar]overlay=x='-1080+1080*t/${duration}':y=0:shortest=1[vout];[2:a]atrim=duration=${duration},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.5,afade=t=out:st=${(duration - 1.5).toFixed(2)}:d=1.5,volume=0.88[aout]" -map "[vout]" -map "[aout]" -c:v libx264 -threads 2 -profile:v high -level 4.1 -crf 19 -preset faster -pix_fmt yuv420p -r 30 -maxrate 10M -bufsize 20M -movflags +faststart -c:a aac -b:a 192k -t ${duration} "${outputVideoPath}"`;

        await new Promise<void>((resolve, reject) => {
          exec(ffmpegCmd, { maxBuffer: 1024 * 1024 * 30, timeout: 240000 }, (error, stdout, stderr) => {
            if (error) {
              const cleanStderr = (stderr || error.message || '').trim();
              const lines = cleanStderr.split('\n').map(l => l.trim()).filter(l => l.length > 0 && !l.startsWith('ffmpeg version') && !l.startsWith('built with') && !l.startsWith('configuration:'));
              const actualError = lines.slice(-3).join(' | ') || error.message;
              this.logger.error(`FFmpeg text story render error: ${error.message}\n${cleanStderr}`);
              reject(new Error(actualError));
            } else {
              this.logger.log(`FFmpeg text story render completed (${duration}s, audioOffset=${startSec}s): ${outputFilename}`);
              resolve();
            }
          });
        });

        const videoUrl = `/storage/videos/${outputFilename}`;

        const updated = await this.prisma.ztteam_images.update({
          where: { id: imageId },
          data: {
            video_url: videoUrl,
            video_status: 'COMPLETED',
            video_engine: 'text_story',
            video_created_at: new Date(),
            error_log: null,
          },
        });

        this.eventEmitter.emit('image.updated', updated);

        try {
          if (fs.existsSync(stage0PngPath)) fs.unlinkSync(stage0PngPath);
          if (fs.existsSync(stage1PngPath)) fs.unlinkSync(stage1PngPath);
        } catch (e) { /** Bỏ qua */ }

        return { success: true, videoUrl };
      }

      /** =========================================================================
       * NHÁNH 2: ĐỊNH DẠNG HOOK IMAGE REEL (ẢNH MÀU CHUYỂN ĐỘNG + 3 ĐOẠN HOOK HIỆN DẦN)
       * ========================================================================= */

      /** 3. Tạo kịch bản Hook 3 đoạn bám sát nội dung gốc bằng AI */
      let hookHtml = '';
      const rawStory = imageRecord.ai_caption || imageRecord.wp_post_title || '';

      const aiResult = await this.aiService.ztteam_generateReelHookStory(
        imageRecord.wp_post_title || 'Compelling Mystery Story',
        rawStory
      );
      hookHtml = aiResult.hookHtml;
      const paragraphs: string[] = Array.isArray(aiResult.paragraphs) && aiResult.paragraphs.length > 0
        ? aiResult.paragraphs
        : [hookHtml];

      /** 4. Tính toán Dynamic Typography chuẩn Reels Safe Zone (rộng 860px, chừa phải 164px & đáy 250px) */
      const plainText = hookHtml.replace(/<[^>]*>?/gm, '');
      const wordCount = plainText.trim().split(/\s+/).length;

      let fontSize = 34;
      let lineMarginBottom = 22;
      let textLineHeight = 1.44;

      if (wordCount <= 65) {
        fontSize = 36;
        lineMarginBottom = 24;
        textLineHeight = 1.46;
      } else if (wordCount > 90) {
        fontSize = 30;
        lineMarginBottom = 18;
        textLineHeight = 1.38;
      }

      /** 5. Xác định màu sắc cố định cho Fanpage nhận bài và Render Canvas đa lớp qua Puppeteer */
      const pageKey = imageRecord.page?.id || imageRecord.page?.name || imageRecord.page_id || '';
      const pal = ztteam_getPageReelPalette(pageKey);
      this.logger.log(`[Reel Theme] Fanpage "${imageRecord.page?.name || 'Mặc định'}" sử dụng bộ màu cố định: ${pal.name}`);

      const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Montserrat:ital,wght@0,400;0,600;0,700;0,800;0,900;1,700;1,900&display=swap" rel="stylesheet">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1080px;
      height: 1920px;
      background: transparent;
      font-family: 'Montserrat', sans-serif !important;
      color: #ffffff;
      overflow: hidden;
      position: relative;
    }

    /** VÙNG TRÊN 40.5% (774px) TRONG SUỐT ĐỂ LỘ VIDEO FULL-COLOR KEN BURNS BÊN DƯỚI */
    .top-transparent-window {
      position: absolute;
      top: 0;
      left: 0;
      width: 1080px;
      height: 774px;
      background: transparent;
    }

    /** NỀN TỐI SANG TRỌNG KÉO DÀI 1146px XUỐNG ĐÁY */
    .section-bottom-seamless {
      position: absolute;
      top: 774px;
      left: 0;
      width: 1080px;
      height: 1146px;
      background: ${pal.background};
    }

    /** KHUNG NỘI DUNG CHUẨN REELS SAFE ZONE (LỀ TRÁI 56px, LỀ PHẢI 164px -> RỘNG 860px) */
    .content-container {
      position: absolute;
      top: 774px;
      left: 0;
      width: 1080px;
      bottom: 240px;
      overflow: hidden;
      padding-left: 56px;
      padding-right: 164px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      z-index: 10;
    }

    /** FANPAGE HEADER */
    .fanpage-header-row {
      width: 860px;
      margin-top: 30px;
      display: flex;
      align-items: center;
      gap: 20px;
    }

    .fanpage-avatar {
      width: 78px;
      height: 78px;
      border-radius: 50%;
      background: ${pal.avatarGrad};
      border: 3px solid ${pal.accentBorder};
      box-shadow: 0 4px 18px rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 32px;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: -0.5px;
      flex-shrink: 0;
      object-fit: cover;
    }

    .fanpage-meta {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .fanpage-name {
      font-size: 34px;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: -0.5px;
      line-height: 1.15;
    }

    .fanpage-accent-bar {
      width: 56px;
      height: 4px;
      border-radius: 99px;
      background: ${pal.accentBorder};
      opacity: 0.9;
    }

    /** ĐƯỜNG KẺ CHỈ VÀNG MẠ THANH MẢNH TRÊN */
    .gold-divider-top {
      width: 860px;
      height: 2px;
      margin-top: 20px;
      margin-bottom: 22px;
      background: linear-gradient(90deg, ${pal.accentBorder} 0%, ${pal.accentBorder} 75%, rgba(243,195,91,0.12) 100%);
      box-shadow: 0 0 10px rgba(243, 195, 91, 0.25);
    }

    /** HOOK BODY TYPOGRAPHY (MONTSERRAT CĂN TRÁI TRONG SAFE ZONE) */
    .hook-body {
      width: 860px;
      display: flex;
      flex-direction: column;
      overflow-wrap: anywhere;
    }

    .hook-p {
      font-size: ${fontSize}px;
      font-weight: 600;
      line-height: ${textLineHeight};
      color: #ffffff;
      text-align: left;
      letter-spacing: -0.2px;
      margin-bottom: ${lineMarginBottom}px;
      text-shadow: 0 2px 8px rgba(0, 0, 0, 0.7);
    }

    .hook-p:last-child {
      margin-bottom: 0;
    }

    .hl {
      color: ${pal.highlightColor} !important;
      font-weight: 800;
      text-shadow: 0 0 14px rgba(243, 195, 91, 0.35);
    }

    /** ĐƯỜNG KẺ CHỈ VÀNG MẠ THANH MẢNH DƯỚI */
    .gold-divider-bottom {
      width: 860px;
      height: 2px;
      margin-top: 16px;
      background: linear-gradient(90deg, ${pal.accentBorder} 0%, ${pal.accentBorder} 75%, rgba(243,195,91,0.12) 100%);
      box-shadow: 0 0 10px rgba(243, 195, 91, 0.25);
    }

    body.stage-0 .stage-1-el,
    body.stage-0 .stage-2-el {
      visibility: hidden !important;
    }

    body.stage-1 .section-bottom-seamless,
    body.stage-1 .fanpage-header-row,
    body.stage-1 .gold-divider-top,
    body.stage-1 .stage-0-el,
    body.stage-1 .stage-2-el {
      visibility: hidden !important;
    }

    body.stage-2 .section-bottom-seamless,
    body.stage-2 .fanpage-header-row,
    body.stage-2 .gold-divider-top,
    body.stage-2 .stage-0-el,
    body.stage-2 .stage-1-el {
      visibility: hidden !important;
    }
  </style>
</head>
<body>
  <div class="top-transparent-window"></div>
  <div class="section-bottom-seamless"></div>

  <div class="content-container">
    <div class="fanpage-header-row">
      ${pageAvatarDataUri
          ? `<img src="${pageAvatarDataUri}" class="fanpage-avatar">`
          : `<div class="fanpage-avatar">${pageName.substring(0, 2).toUpperCase()}</div>`
        }
      <div class="fanpage-meta">
        <div class="fanpage-name">${pageName}</div>
        <div class="fanpage-accent-bar"></div>
      </div>
    </div>

    <div class="gold-divider-top"></div>

    <div class="hook-body">
      ${paragraphs.map((p, idx) => {
        const stageCls = idx === 0 ? 'stage-0-el' : (idx === 1 ? 'stage-1-el' : 'stage-2-el');
        return `<p class="hook-p ${stageCls}">${p}</p>`;
      }).join('\n      ')}
    </div>

    <div class="gold-divider-bottom ${paragraphs.length >= 3 ? 'stage-2-el' : (paragraphs.length === 2 ? 'stage-1-el' : 'stage-0-el')}"></div>
  </div>
</body>
</html>`;

      browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--disable-breakpad',
          '--disable-software-rasterizer',
          '--disable-background-networking',
        ],
      });
      const page = await browser.newPage();
      await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
      await page.setContent(htmlContent, { waitUntil: 'load' });
      await page.evaluateHandle('document.fonts.ready');
      await page.evaluate(() => {
        const container = document.querySelector<HTMLElement>('.content-container')!;
        const body = document.querySelector<HTMLElement>('.hook-body')!;
        const paragraphs = Array.from(body.querySelectorAll<HTMLElement>('.hook-p'));
        if (!paragraphs.length) return;
        const available = container.getBoundingClientRect().bottom - body.getBoundingClientRect().top - 20;
        let fontSize = parseFloat(getComputedStyle(paragraphs[0]).fontSize);
        while (body.scrollHeight > available && fontSize > 24) {
          fontSize -= 1;
          paragraphs.forEach((paragraph) => { paragraph.style.fontSize = `${fontSize}px`; });
        }
      });

      const hasStage1 = paragraphs.length >= 2;
      const hasStage2 = paragraphs.length >= 3;

      const stage0PngPath = path.join(tempDir, 'frame_overlay_stage0.png');
      const stage1PngPath = path.join(tempDir, 'frame_overlay_stage1.png');
      const stage2PngPath = path.join(tempDir, 'frame_overlay_stage2.png');

      /** Chụp lớp nền + Header + Đoạn Hook 1 (hiện ngay từ giây 0) */
      await page.evaluate(() => { document.body.className = 'stage-0'; });
      await page.screenshot({ path: stage0PngPath, omitBackground: true, type: 'png' });

      if (hasStage1) {
        await page.evaluate(() => { document.body.className = 'stage-1'; });
        await page.screenshot({ path: stage1PngPath, omitBackground: true, type: 'png' });
      }
      if (hasStage2) {
        await page.evaluate(() => { document.body.className = 'stage-2'; });
        await page.screenshot({ path: stage2PngPath, omitBackground: true, type: 'png' });
      }

      await browser.close();
      browser = null;

      if (!fs.existsSync(stage0PngPath)) {
        throw new Error('Lỗi Puppeteer: File frame_overlay_stage0.png không được tạo thành công.');
      }

      /** 6. Lấy file nhạc nền BGM và cắt đoạn ngẫu nhiên chống trùng Audio Fingerprint */
      const preferredBgm = options?.bgmFilename || imageRecord.page?.default_bgm;
      const audioPath = this.bgmService.ztteam_resolveBgmPath(preferredBgm);

      /** 7. Render Video FULL-COLOR Ken Burns đa hướng + Hiện chữ theo nhịp + Thanh tiến trình */
      const videosDir = ztteam_getVideosPath();
      if (!fs.existsSync(videosDir)) {
        fs.mkdirSync(videosDir, { recursive: true });
      }

      const timestamp = Date.now();
      const outputFilename = `hook_reel_${imageId}_${timestamp}.mp4`;
      const outputVideoPath = path.join(videosDir, outputFilename);

      const duration = Math.min(20, Math.max(11, Math.ceil(wordCount / 5.5)));
      const { startSec, loopArg } = await this.ztteam_getAudioSlice(audioPath, duration);

      const motionVariant = Math.floor(Math.random() * 4);
      const frames = duration * 30;
      const progress = `on/${frames - 1}`;
      const zoom = [
        `1+0.14*${progress}`,
        `1.14-0.14*${progress}`,
        `1.12+0.05*${progress}`,
        `1.12+0.05*${progress}`,
      ][motionVariant];
      const pan = ['0.5', '0.5', progress, `(1-${progress})`][motionVariant];
      const kenBurnsFilter = `zoompan=z='${zoom}':x='(iw-iw/zoom)*${pan}':y='(ih-ih/zoom)/2':d=${frames}:s=1080x774:fps=30`;

      const stage1At = Number((duration * 0.22).toFixed(2));
      const stage2At = Number((duration * 0.48).toFixed(2));
      const barColorHex = pal.accentBorder.replace('#', '0x');

      /** Xây dựng danh sách input và filter_complex linh hoạt theo số đoạn văn */
      const inputArgs: string[] = [
        `-i "${sourceImagePath}"`,
        `-loop 1 -framerate 30 -t ${duration} -i "${stage0PngPath}"`,
      ];
      let nextIdx = 2;
      let stage1Idx = -1;
      let stage2Idx = -1;

      if (hasStage1) {
        inputArgs.push(`-loop 1 -framerate 30 -t ${duration} -i "${stage1PngPath}"`);
        stage1Idx = nextIdx++;
      }
      if (hasStage2) {
        inputArgs.push(`-loop 1 -framerate 30 -t ${duration} -i "${stage2PngPath}"`);
        stage2Idx = nextIdx++;
      }

      inputArgs.push(`${loopArg}-ss ${startSec} -t ${duration + 1} -i "${audioPath}"`);
      const audioIdx = nextIdx;

      const filterParts: string[] = [
        `[0:v]eq=contrast=1.08:saturation=1.18:brightness=0.02,unsharp=5:5:0.45:5:5:0.0,scale=2160:1548:force_original_aspect_ratio=increase,crop=2160:1548,${kenBurnsFilter}[fg]`,
        `color=c=#011114:s=1080x1920:r=30:d=${duration}[base]`,
        `[base][fg]overlay=0:0[with_img]`,
        `[with_img][1:v]overlay=0:0[s0]`,
      ];

      let lastVideoLabel = 's0';
      if (hasStage1 && stage1Idx >= 0) {
        filterParts.push(`[${stage1Idx}:v]format=rgba,fade=t=in:st=${stage1At}:d=0.45:alpha=1[p1]`);
        filterParts.push(`[${lastVideoLabel}][p1]overlay=0:0:enable='gte(t,${stage1At})'[s1]`);
        lastVideoLabel = 's1';
      }
      if (hasStage2 && stage2Idx >= 0) {
        filterParts.push(`[${stage2Idx}:v]format=rgba,fade=t=in:st=${stage2At}:d=0.45:alpha=1[p2]`);
        filterParts.push(`[${lastVideoLabel}][p2]overlay=0:0:enable='gte(t,${stage2At})'[s2]`);
        lastVideoLabel = 's2';
      }

      /** Thanh tiến trình đọc trượt mượt trên đường ranh giới ảnh/chữ (y=770) */
      filterParts.push(`color=c=${barColorHex}:s=1080x6:r=30:d=${duration}[bar]`);
      filterParts.push(`[${lastVideoLabel}][bar]overlay=x='-1080+1080*t/${duration}':y=770:shortest=1[vout]`);

      /** Nhạc nền bắt đầu từ vị trí ngẫu nhiên trong bản nhạc. */
      filterParts.push(`[${audioIdx}:a]atrim=duration=${duration},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.45,afade=t=out:st=${(duration - 1.5).toFixed(2)}:d=1.5,volume=0.88[aout]`);

      const ffmpegCmd = `ffmpeg -y -filter_complex_threads 2 ${inputArgs.join(' ')} -filter_complex "${filterParts.join(';')}" -map "[vout]" -map "[aout]" -c:v libx264 -threads 2 -profile:v high -level 4.1 -crf 19 -preset faster -pix_fmt yuv420p -r 30 -maxrate 10M -bufsize 20M -movflags +faststart -c:a aac -b:a 192k -t ${duration} "${outputVideoPath}"`;

      await new Promise<void>((resolve, reject) => {
        exec(ffmpegCmd, { maxBuffer: 1024 * 1024 * 30, timeout: 240000 }, (error, stdout, stderr) => {
          if (error) {
            const cleanStderr = (stderr || error.message || '').trim();
            const lines = cleanStderr.split('\n').map(l => l.trim()).filter(l => l.length > 0 && !l.startsWith('ffmpeg version') && !l.startsWith('built with') && !l.startsWith('configuration:'));
            const actualError = lines.slice(-3).join(' | ') || error.message;
            this.logger.error(`FFmpeg render error: ${error.message}\n${cleanStderr}`);
            reject(new Error(actualError));
          } else {
            this.logger.log(`FFmpeg hook reel completed (${duration}s, motion=${motionVariant}, audioOffset=${startSec}s): ${outputFilename}`);
            resolve();
          }
        });
      });

      const videoUrl = `/storage/videos/${outputFilename}`;

      /** 8. Cập nhật kết quả vào database */
      const updated = await this.prisma.ztteam_images.update({
        where: { id: imageId },
        data: {
          video_url: videoUrl,
          video_status: 'COMPLETED',
          video_engine: 'hook_image',
          video_created_at: new Date(),
          error_log: null,
        },
      });

      this.eventEmitter.emit('image.updated', updated);

      /** Dọn dẹp các frame tạm */
      try {
        if (fs.existsSync(stage0PngPath)) fs.unlinkSync(stage0PngPath);
        if (fs.existsSync(stage1PngPath)) fs.unlinkSync(stage1PngPath);
        if (fs.existsSync(stage2PngPath)) fs.unlinkSync(stage2PngPath);
      } catch (e) {
        /** Bỏ qua */
      }

      return { success: true, videoUrl };
    } catch (err: any) {
      this.logger.error(`Hook video render failed for ${imageId}: ${err.message}`);
      if (browser) {
        try { await browser.close(); } catch (e) { /** Bỏ qua */ }
      }

      await this.prisma.ztteam_images.update({
        where: { id: imageId },
        data: {
          video_status: 'FAILED',
          error_log: `Hook Render Error: ${err.message}`,
        },
      });

      this.eventEmitter.emit('image.updated', { id: imageId, video_status: 'FAILED' });

      /** Gửi thông báo lỗi chi tiết qua Telegram cho Admin */
      try {
        const extractedError = ztteam_extractErrorMessage(err);
        const postTitle = imageRecord?.wp_post_title || 'Bài viết #' + imageId;
        const pageTitle = imageRecord?.page?.name || 'Chưa gán Fanpage';
        const teleMessage = this.telegramService.ztteam_formatAlert({
          systemName: 'Render Video Hook (FFmpeg / AI)',
          fanpageName: pageTitle,
          postTitle,
          step: /openai|gpt|gemini|google|deepseek|ai/i.test(extractedError)
            ? 'Bước 1/2: Tạo kịch bản 3 đoạn hook bằng AI'
            : 'Bước 2/2: Ghép phụ đề, hiệu ứng Ken Burns & lồng nhạc nền bằng FFmpeg',
          rawError: extractedError,
          nextAction: 'Hệ thống đã tự động bỏ qua video này và tiếp tục xử lý các bài tiếp theo.',
        });
        await this.telegramService.ztteam_sendMessage(teleMessage);
      } catch (teleErr) {
        /** Bỏ qua nếu lỗi gửi Telegram */
      }

      return { success: false, error: ztteam_extractErrorMessage(err) };
    }
  }
}
