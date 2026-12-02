import { ref } from 'vue';

type Handler = (msg: any) => void;

const handlers = new Set<Handler>();
let socket: WebSocket | null = null;
let retry = 0;
let heartbeat = 0;
let stopped = false;

export const socketConnected = ref(false);

export function connectSocket(): void {
  stopped = false;
  if (socket && (socket.readyState === 0 || socket.readyState === 1)) return;

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  socket = new WebSocket(`${proto}://${location.host}/ws`);

  socket.onopen = () => {
    socketConnected.value = true;
    retry = 0;
    // 每 25 秒 ping 一次，防止代理把空闲连接掐掉、也顺便让在线状态更准
    clearInterval(heartbeat);
    heartbeat = window.setInterval(() => {
      if (socket?.readyState === 1) socket.send(JSON.stringify({ type: 'ping' }));
    }, 25000);
  };

  socket.onmessage = (ev) => {
    let msg: any;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== 'string') return;
    handlers.forEach((h) => h(msg));
  };

  socket.onclose = (ev) => {
    socketConnected.value = false;
    socket = null;
    clearInterval(heartbeat);
    if (ev.code === 4001) {
      stopped = true;
      window.dispatchEvent(new CustomEvent('welog:unauthorized'));
      return;
    }
    if (stopped) return;
    const delay = Math.min(1000 * 2 ** retry++, 15000);
    window.setTimeout(connectSocket, delay);
  };
}

export function onSocket(handler: Handler): () => void {
  handlers.add(handler);
  return () => handlers.delete(handler);
}

export function disconnectSocket(): void {
  stopped = true;
  clearInterval(heartbeat);
  socket?.close();
  socket = null;
  socketConnected.value = false;
}
