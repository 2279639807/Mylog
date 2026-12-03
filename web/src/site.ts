import { reactive } from 'vue';
import { api } from './api';

export interface SocialLink {
  type: string;
  label: string;
  url: string;
}

export interface SiteInfo {
  name: string;
  description: string;
  icp: string;
  footer: string;
  about: string;
  socials: SocialLink[];
  background: string;
  favicon: string;
  ownerId: number | null;
  canManage: boolean;
}

export const siteState = reactive<SiteInfo & { loaded: boolean }>({
  name: 'welog',
  description: '把想法写下来，和同好聊一聊',
  icp: '',
  footer: '',
  about: '',
  socials: [],
  background: '',
  favicon: '',
  ownerId: null,
  canManage: false,
  loaded: false,
});

let loading: Promise<void> | null = null;

/** 把 <link rel="icon"> 换成站点的图标；url 为空就退回默认的 svg */
export function applyFavicon(url: string) {
  const href = url || '/favicon.svg';
  document
    .querySelectorAll("link[rel='icon'], link[rel='shortcut icon'], link[rel='apple-touch-icon']")
    .forEach((el) => el.remove());

  const link = document.createElement('link');
  link.rel = 'icon';
  link.href = href;
  if (href.endsWith('.svg')) link.type = 'image/svg+xml';
  else if (href.endsWith('.ico')) link.type = 'image/x-icon';
  else if (href.endsWith('.png')) link.type = 'image/png';
  document.head.appendChild(link);

  siteState.favicon = url;
}

export async function loadSiteInfo(force = false) {
  if (!force && siteState.loaded) return siteState;
  if (!loading) {
    loading = (async () => {
      try {
        const { site } = await api.get<{ site: SiteInfo }>('/site');
        Object.assign(siteState, site, { loaded: true });
        applyFavicon(site.favicon || '');
      } catch {
        /* 拿不到站点信息就先用默认值 */
      } finally {
        loading = null;
      }
    })();
  }
  await loading;
  return siteState;
}
