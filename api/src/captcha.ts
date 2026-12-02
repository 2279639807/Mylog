import { create as createSvg } from 'svg-captcha';
import { randomUUID } from 'node:crypto';

const TTL = 5 * 60 * 1000;
const store = new Map<string, { text: string; exp: number }>();

// 定期清掉过期验证码，避免内存里越攒越多
const cleaner = setInterval(() => {
  const now = Date.now();
  for (const [id, rec] of store) if (rec.exp < now) store.delete(id);
}, 60 * 1000);
cleaner.unref?.();

export function createCaptcha() {
  const cap = createSvg({
    size: 4,
    noise: 3,
    color: true,
    background: '#f2f8ff',
    width: 120,
    height: 40,
    fontSize: 46,
    charPreset: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', // 去掉易混淆的 0/O/1/I
  });

  const id = randomUUID();
  store.set(id, { text: cap.text.toLowerCase(), exp: Date.now() + TTL });

  return {
    id,
    svg: cap.data,
    // 只在本地调试时返回答案（生产环境不设置 CAPTCHA_DEBUG 就不会出现）
    ...(process.env.CAPTCHA_DEBUG === '1' ? { answer: cap.text } : {}),
  };
}

/** 一次性校验：校验完立即销毁，防止同一个码被重复使用 */
export function checkCaptcha(id: unknown, code: unknown): boolean {
  if (typeof id !== 'string' || typeof code !== 'string') return false;
  const rec = store.get(id);
  if (!rec) return false;
  store.delete(id);
  if (rec.exp < Date.now()) return false;
  return rec.text === code.trim().toLowerCase();
}

/* ---------------- 简易内存限流 ---------------- */
const hits = new Map<string, number[]>();

/** 固定窗口限流：windowMs 内最多 limit 次 */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

const rateCleaner = setInterval(() => {
  const now = Date.now();
  for (const [k, arr] of hits) {
    const alive = arr.filter((t) => now - t < 60 * 60 * 1000);
    if (alive.length) hits.set(k, alive);
    else hits.delete(k);
  }
}, 10 * 60 * 1000);
rateCleaner.unref?.();
