/** 社交按钮：站长和普通用户都用同一套结构，存在各自的 users.socials 里 */

export interface SocialLink {
  type: string;
  label: string;
  url: string;
}

export const MAX_SOCIALS = 8;

/** 支持的平台；前端下拉框按这个顺序排 */
export const SOCIAL_TYPES = [
  'github',
  'wechat',
  'xhs',
  'instagram',
  'youtube',
  'douyin',
  'bilibili',
  'mail',
  'rss',
  'link',
] as const;

export const SOCIAL_NAMES: Record<string, string> = {
  github: 'GitHub',
  wechat: '微信',
  xhs: '小红书',
  instagram: 'Instagram',
  youtube: 'YouTube',
  douyin: '抖音',
  bilibili: 'B站',
  mail: '邮箱',
  rss: 'RSS',
  link: '链接',
};

const ALLOWED = new Set<string>(SOCIAL_TYPES);

/** 只保留有合法 url 的项（http/https/mailto），最多 MAX_SOCIALS 个；type 不认识就退化成「链接」 */
export function parseSocials(raw: unknown): SocialLink[] {
  let arr: any = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];

  const out: SocialLink[] = [];
  for (const s of arr) {
    if (!s || typeof s.url !== 'string') continue;
    const url = s.url.trim().slice(0, 300);
    // 只允许 http(s)/mailto，或者不带协议的纯文本（微信号之类，当成相对链接）
    // 拦住 javascript: / data: 等伪协议，避免点击时执行脚本
    const safeScheme = /^(https?:\/\/|mailto:)/i.test(url);
    const bare = /^[A-Za-z0-9_\-./#?=&%+@]{1,300}$/.test(url);
    if (!safeScheme && !bare) continue;

    const type = String(s.type || 'link');
    const safeType = ALLOWED.has(type) ? type : 'link';
    out.push({
      type: safeType,
      label: String(s.label || SOCIAL_NAMES[safeType] || '链接').slice(0, 20),
      url,
    });
    if (out.length >= MAX_SOCIALS) break;
  }
  return out;
}
