export interface SocialLink {
  type: string;
  label: string;
  url: string;
}

export interface User {
  id: number;
  username: string;
  displayName: string;
  bio?: string;
  avatar?: string | null;
  socials?: SocialLink[];
  email?: string | null;
  emailVerified?: boolean;
}

export interface Attachment {
  name: string;
  url: string;
  size: number;
}

export interface PostItem {
  id: number;
  title: string;
  excerpt: string;
  content?: string;
  status: string;
  slug?: string | null;
  cover?: string | null;
  coverThumb?: string | null;
  tags?: string[];
  category?: string;
  publishedAt?: string | null;
  hidden?: boolean;
  attachments?: Attachment[];
  createdAt: string;
  likes: number;
  liked?: boolean;
  author: {
    id: number;
    username: string;
    displayName: string;
    avatar?: string | null;
    socials?: SocialLink[];
    title?: string | null;
    avatarRing?: boolean;
  };
}

export interface Message {
  id: number;
  fromUserId: number;
  toUserId: number;
  content: string;
  at: string;
  readAt: string | null;
}

export interface Conversation {
  user: { id: number; username: string; displayName: string; avatar?: string | null };
  lastText: string;
  at: string;
  unread: number;
  online: boolean;
}

export interface Friend extends User {
  online: boolean;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  // 只有真的有 body 才带 Content-Type：
  // Fastify 对「声明了 application/json 但没有 body」的请求会直接 400，DELETE 就会踩到
  const headers: Record<string, string> = { ...((init.headers as Record<string, string>) || {}) };
  if (init.body !== undefined && init.body !== null) {
    headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
  }

  let res: Response;
  try {
    res = await fetch('/api' + path, {
      credentials: 'include',
      ...init,
      headers,
    });
  } catch {
    throw new ApiError('连不上服务器，请确认网络，或后端 api 是否已启动（npm run dev）', 0);
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json().catch(() => null)
    : null;

  if (!res.ok) {
    // 会话失效（比如账号在别处登录被顶掉）时通知全局，让界面退回登录
    if (
      res.status === 401 &&
      !path.startsWith('/auth/login') &&
      !path.startsWith('/auth/register') &&
      !path.startsWith('/auth/captcha')
    ) {
      window.dispatchEvent(new CustomEvent('welog:unauthorized'));
    }

    let message = data?.error;
    if (!message) {
      message =
        res.status >= 500
          ? '后端服务没有响应，确认 api 已在 8080 端口运行（cd api && npm run dev）'
          : `请求失败（${res.status}）`;
    }
    throw new ApiError(message, res.status);
  }

  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

/* ---------- 时间工具 ---------- */
export function fmtDate(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
}

export function fmtTime(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function fromNow(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  const diff = Date.now() - d.getTime();
  if (Number.isNaN(diff)) return '';
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} 小时前`;
  const day = Math.floor(h / 24);
  if (day < 30) return `${day} 天前`;
  return fmtDate(iso);
}
