export const ZTTEAM_VIDEO_LINK_VIEW_THRESHOLD = 500;

export function ztteam_stripCaptionLinks(caption: string): string {
  return caption
    .split(/\r?\n/)
    .map((line) => {
      const withoutUrl = line.replace(/https?:\/\/\S+/gi, '').trimEnd();
      if (withoutUrl === line) return line;
      const prompt = /^(?:[👉🔥📌👇🔗]\s*)?(?:discover more here|read the full story|check out the details|full article link|learn more at|read more):?$/iu;
      return prompt.test(withoutUrl.trim()) ? '' : withoutUrl;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
