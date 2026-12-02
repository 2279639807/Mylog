import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import { userIdFromToken } from './auth.js';
import { addSocket, broadcast, dropSocket, isOnline, onlineCount, onlineIds } from './presence.js';

function readToken(cookieHeader: string | undefined): number | null {
  if (!cookieHeader) return null;
  const hit = cookieHeader
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith('welog_token='));
  if (!hit) return null;
  return userIdFromToken(decodeURIComponent(hit.slice('welog_token='.length)));
}

/**
 * 挂在 http server 的 upgrade 事件上，只接管 /ws。
 * 浏览器握手会自动带上同站 cookie，所以不需要额外的 token 参数。
 */
export function attachWebSocket(server: Server): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/ws')) return; // 其它 upgrade 交给别人

    const userId = readToken(req.headers.cookie);
    if (!userId) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      addSocket(userId, ws);
      // 连上就先给一份「当前在线名单」快照，避免后进的人看不到先在线的人
      ws.send(JSON.stringify({ type: 'hello', online: onlineCount(), onlineIds: onlineIds() }));
      broadcast({ type: 'presence', userId, online: true }, userId);

      // 心跳：客户端每 25s 发一次 ping，回 pong 时顺带把在线名单同步过去，
      // 这样即使中间漏掉某个 presence 事件，UI 也会在 25 秒内自愈
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw));
          if (msg?.type === 'ping') {
            ws.send(
              JSON.stringify({ type: 'pong', online: onlineCount(), onlineIds: onlineIds(), ts: Date.now() })
            );
          }
        } catch {
          /* ignore */
        }
      });

      ws.on('close', () => {
        dropSocket(userId, ws);
        if (!isOnline(userId)) broadcast({ type: 'presence', userId, online: false }, userId);
      });

      ws.on('error', () => ws.close());
    });
  });
}
