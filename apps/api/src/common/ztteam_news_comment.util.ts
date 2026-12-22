/**
 * ZTTeam: Utility tao binh luan chuan bao chi / tin tuc (News Publisher Standard)
 * Khong dung emoji spam, clickbait re tien de tranh thuat toan Facebook danh gia thap.
 */

export const ZTTEAM_NEWS_COMMENT_PREFIXES = [
  'Full story:',
  'Read more:',
  'Details:',
  'Full article:',
];

export const ZTTEAM_NEWS_CAPTION_CTA = '...Full story in the comments';

/**
 * Tạo bình luận gắn link ngắn gọn chuẩn tin tức (1 dòng ngắn + link).
 * Tự động bỏ qua các đoạn comment dài dòng cũ (ai_first_comment nhiều câu).
 */
export function ztteam_getNewsComment(wpPostUrl?: string | null, customComment?: string | null): string {
  const cleanUrl = (wpPostUrl || '').trim();
  const cleanCustom = (customComment || '').trim();

  if (
    cleanCustom &&
    !cleanCustom.includes('yourwebsite.com') &&
    !cleanCustom.includes('👇👇👇') &&
    !cleanCustom.includes('\n') &&
    cleanCustom.length <= 160 &&
    (!cleanUrl || cleanCustom.includes(cleanUrl))
  ) {
    const textWithoutUrl = cleanUrl ? cleanCustom.replace(cleanUrl, '').trim() : cleanCustom;
    if (textWithoutUrl.length <= 40) {
      return cleanCustom;
    }
  }

  if (!cleanUrl) {
    return '';
  }

  const prefix = ZTTEAM_NEWS_COMMENT_PREFIXES[Math.floor(Math.random() * ZTTEAM_NEWS_COMMENT_PREFIXES.length)];
  return `${prefix} ${cleanUrl}`;
}
