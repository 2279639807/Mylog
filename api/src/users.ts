/**
 * 用户名可能是手机号或邮箱，公开展示时做脱敏：
 * 13800138000 -> 138****8000
 * hi@example.com -> h***@example.com
 * welog -> welog
 */
export function maskUsername(username: string): string {
  const v = String(username ?? '');
  if (/^1[3-9]\d{9}$/.test(v)) return v.slice(0, 3) + '****' + v.slice(-4);
  if (v.includes('@')) {
    const [name, domain] = v.split('@');
    return `${name.slice(0, 1)}***@${domain}`;
  }
  return v;
}
