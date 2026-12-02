export interface SocialLink {
  type: string;
  label: string;
  url: string;
}

/** 下拉框顺序 / 默认文案，和 api 的 socials.ts 保持一致 */
export const SOCIAL_OPTIONS: { value: string; label: string }[] = [
  { value: 'github', label: 'GitHub' },
  { value: 'wechat', label: '微信' },
  { value: 'xhs', label: '小红书' },
  { value: 'instagram', label: 'Instagram' },
  { value: 'youtube', label: 'YouTube' },
  { value: 'douyin', label: '抖音' },
  { value: 'bilibili', label: 'B站' },
  { value: 'mail', label: '邮箱' },
  { value: 'rss', label: 'RSS' },
  { value: 'link', label: '链接' },
];

export const SOCIAL_ICON: Record<string, string> = {
  github: 'github',
  wechat: 'wechat',
  xhs: 'xhs',
  instagram: 'instagram',
  youtube: 'youtube',
  douyin: 'music',
  bilibili: 'bilibili',
  mail: 'mail',
  rss: 'rss',
  link: 'globe',
};

export const socialIcon = (type: string) => SOCIAL_ICON[type] ?? 'globe';

export const socialLabel = (type: string) =>
  SOCIAL_OPTIONS.find((o) => o.value === type)?.label ?? '链接';

export const MAX_SOCIALS = 8;
