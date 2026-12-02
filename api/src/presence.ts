import type { WebSocket } from 'ws';

/**
 * 在线连接表。个人站只跑一个 api 容器，所以进程内 Map 就够了；
 * 以后要多实例，把这里换成 Redis pub/sub 即可，其它代码不用动。
 */
const sockets = new Map<number, Set<WebSocket>>();

export function addSocket(userId: number, ws: WebSocket): void {
  let set = sockets.get(userId);
  if (!set) {
    set = new Set();
    sockets.set(userId, set);
  }
  set.add(ws);
}

export function dropSocket(userId: number, ws: WebSocket): void {
  const set = sockets.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) sockets.delete(userId);
}

export function isOnline(userId: number): boolean {
  return sockets.has(userId);
}

export function onlineCount(): number {
  return sockets.size;
}

export function onlineIds(): number[] {
  return [...sockets.keys()];
}

export function sendTo(userId: number, payload: unknown): void {
  const set = sockets.get(userId);
  if (!set) return;
  const data = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === 1) ws.send(data);
  }
}

export function broadcast(payload: unknown, exceptUserId?: number): void {
  const data = JSON.stringify(payload);
  for (const [uid, set] of sockets) {
    if (uid === exceptUserId) continue;
    for (const ws of set) {
      if (ws.readyState === 1) ws.send(data);
    }
  }
}

/** 账号在别处登录时，把旧连接踢掉（浏览器收到 4001 会提示被挤下线） */
export function closeUserSockets(userId: number, code = 4001, reason = 'logged in elsewhere'): void {
  const set = sockets.get(userId);
  if (!set) return;
  for (const ws of [...set]) {
    try {
      ws.close(code, reason);
    } catch {
      /* ignore */
    }
  }
  sockets.delete(userId);
}
