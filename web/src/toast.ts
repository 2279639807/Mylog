import { reactive } from 'vue';

export type ToastKind = 'ok' | 'err' | 'info';

export interface ToastItem {
  id: number;
  text: string;
  kind: ToastKind;
}

/** 全局轻提示：任何页面都能调用，ToastHost 负责渲染 */
export const toasts = reactive<ToastItem[]>([]);

let seq = 0;

function push(text: string, kind: ToastKind, ms: number) {
  const id = ++seq;
  toasts.push({ id, text, kind });
  // 最多同时显示 3 条，旧的先退场
  while (toasts.length > 3) toasts.shift();
  window.setTimeout(() => {
    const i = toasts.findIndex((t) => t.id === id);
    if (i >= 0) toasts.splice(i, 1);
  }, ms);
}

export const notify = {
  ok: (text: string) => push(text, 'ok', 2400),
  info: (text: string) => push(text, 'info', 2600),
  err: (text: string) => push(text, 'err', 3600),
};
