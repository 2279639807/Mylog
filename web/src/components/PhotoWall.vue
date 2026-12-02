<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api';
import { useAuth } from '../stores/auth';
import Icon from './Icon.vue';

/** 工作台右栏的照片墙：完整墙的缩略版，也能直接拖动摆位置 */
interface Photo {
  id: number;
  url: string;
  x: number;
  y: number;
  rotate: number;
  z: number;
  note: string;
}

const auth = useAuth();
const router = useRouter();
const photos = ref<Photo[]>([]);
const total = ref(0);
const max = ref(15);
const loaded = ref(false);
const boardEl = ref<HTMLElement | null>(null);

/** 全局坐标（0-100）压进这张小卡片：横向 ×0.8，纵向 ×0.82 */
const MAP_X = 0.8;
const MAP_Y = 0.82;

const shown = computed(() => photos.value.slice(0, 15));

function styleOf(p: Photo, i: number) {
  return {
    left: p.x * MAP_X + '%',
    top: p.y * MAP_Y + '%',
    zIndex: p.z || i + 1,
    '--rot': `${p.rotate}deg`,
  };
}

function open() {
  router.push('/photos');
}

async function load() {
  if (!auth.user) return;
  try {
    const data = await api.get<{ photos: Photo[]; total?: number; max?: number }>(
      `/photos?userId=${auth.user.id}&limit=200`
    );
    max.value = data.max ?? 15;
    photos.value = data.photos;
    total.value = data.total ?? data.photos.length;
  } catch {
    /* 静默：墙上没东西不影响工作台 */
  } finally {
    loaded.value = true;
  }
}

/* ---------------- 拖动 ---------------- */

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

let drag:
  | {
      p: Photo;
      el: HTMLElement;
      rect: DOMRect;
      startX: number;
      startY: number;
      ox: number;
      oy: number;
      moved: boolean;
    }
  | null = null;

let suppress = false;
let suppressTimer = 0;

function onDown(e: PointerEvent, p: Photo) {
  if (e.button !== 0 || !boardEl.value) return;
  const el = e.currentTarget as HTMLElement;
  const rect = boardEl.value.getBoundingClientRect();

  suppress = false;
  drag = {
    p,
    el,
    rect,
    startX: e.clientX,
    startY: e.clientY,
    ox: p.x,
    oy: p.y,
    moved: false,
  };

  const top = Math.max(0, ...photos.value.map((x) => x.z || 0)) + 1;
  p.z = top;

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onUp);
}

function onMove(e: PointerEvent) {
  if (!drag) return;
  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;

  drag.moved = true;
  suppress = true;
  drag.el.classList.add('grab');

  const elW = (drag.el.offsetWidth / drag.rect.width) * 100;
  const elH = (drag.el.offsetHeight / drag.rect.height) * 100;
  const maxX = Math.max(0, (100 - elW) / MAP_X);
  const maxY = Math.max(0, (100 - elH) / MAP_Y);

  drag.p.x = Math.round(
    clamp(drag.ox + (dx / drag.rect.width) * (100 / MAP_X), 0, maxX) * 100
  ) / 100;
  drag.p.y = Math.round(
    clamp(drag.oy + (dy / drag.rect.height) * (100 / MAP_Y), 0, maxY) * 100
  ) / 100;
}

async function onUp() {
  window.removeEventListener('pointermove', onMove);
  window.removeEventListener('pointerup', onUp);
  window.removeEventListener('pointercancel', onUp);
  if (!drag) return;

  const { p, el, moved } = drag;
  drag = null;
  el.classList.remove('grab');

  if (moved) {
    suppress = true;
    clearTimeout(suppressTimer);
    // 让这次误触发的 click 失效
    suppressTimer = window.setTimeout(() => (suppress = false), 350);
    try {
      await api.patch(`/photos/${p.id}`, { x: p.x, y: p.y, z: p.z });
    } catch {
      /* 位置没存上也不影响下次再拖 */
    }
  }
}

function onBoardClick() {
  if (suppress) return;
  open();
}

onMounted(load);
onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onMove);
  window.removeEventListener('pointerup', onUp);
  window.removeEventListener('pointercancel', onUp);
  clearTimeout(suppressTimer);
});
</script>

<template>
  <section class="card wall wall-preview">
    <div class="head">
      <b>照片墙</b>
      <span class="chip">{{ total }}/{{ max }}</span>
      <span class="go">进入 <Icon name="arrow" :size="11" /></span>
    </div>

    <div ref="boardEl" class="board" @click="onBoardClick">
      <template v-if="photos.length">
        <div
          v-for="(p, i) in shown"
          :key="p.id"
          class="mini"
          :style="styleOf(p, i)"
          @pointerdown.prevent="onDown($event, p)"
        >
          <img :src="p.url" alt="" draggable="false" loading="lazy" />
        </div>
        <span v-if="photos.length > shown.length" class="more">
          +{{ photos.length - shown.length }}
        </span>
      </template>

      <div v-else class="hollow">
        <span class="plus"><Icon name="plus" :size="22" /></span>
        <b>{{ loaded ? '照片墙还空着' : '加载中…' }}</b>
        <span>贴几张照片，它会自己散成一面墙</span>
        <em v-if="loaded">点这里进入</em>
      </div>
    </div>

    <div class="foot">
      <span>拖动 · 叠放 · 备注</span>
      <span class="tip">点击查看</span>
    </div>
  </section>
</template>

<style scoped>
.wall {
  display: flex;
  flex-direction: column;
  padding: 20px 18px 14px;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 4px;
}

.head b {
  font-size: 13px;
  font-weight: 600;
}

.head .go {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10.5px;
  color: #8fb0c6;
}

.board {
  position: relative;
  flex: 1;
  min-height: 380px;
  margin: 12px 0 10px;
  border-radius: 18px;
  overflow: hidden;
  cursor: pointer;
}

.mini {
  position: absolute;
  width: 30%;
  padding: 5px;
  background: #fff;
  border-radius: 3px;
  box-shadow: 0 12px 26px rgba(40, 70, 100, 0.2), 0 1px 3px rgba(40, 70, 100, 0.14);
  transform: rotate(var(--rot));
  transition: transform 0.18s ease, box-shadow 0.18s ease;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.mini:hover {
  transform: rotate(var(--rot)) scale(1.04);
  box-shadow: 0 18px 34px rgba(40, 70, 100, 0.26);
}

.mini.grab {
  cursor: grabbing;
  transition: none;
  transform: rotate(var(--rot)) scale(1.06);
  box-shadow: 0 22px 40px rgba(40, 70, 100, 0.3);
}

.mini img {
  display: block;
  width: 100%;
  height: auto;
  max-height: 150px;
  object-fit: cover;
  border-radius: 1px;
  background: #eef3f8;
  pointer-events: none;
}

.more {
  position: absolute;
  right: 6px;
  bottom: 6px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.86);
  font-size: 9.5px;
  color: #7b93a6;
}

.hollow {
  height: 100%;
  min-height: 380px;
  border-radius: 18px;
  border: 1px dashed rgba(120, 160, 195, 0.45);
  background: rgba(255, 255, 255, 0.42);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 9px;
  color: #93a9ba;
  text-align: center;
  transition: background 0.2s ease;
}

.hollow .plus {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #6fd4ee, #4e9be6);
  box-shadow: 0 12px 26px rgba(76, 168, 214, 0.32);
  margin-bottom: 2px;
}

.hollow b {
  font-size: 13px;
  color: #5f7b91;
}

.hollow span {
  font-size: 10.5px;
  line-height: 1.7;
}

.hollow em {
  margin-top: 4px;
  padding: 4px 12px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.9);
  font-size: 10.5px;
  font-style: normal;
  color: #5a8099;
  box-shadow: 0 4px 12px rgba(90, 130, 170, 0.14);
}

.board:hover .hollow {
  background: rgba(255, 255, 255, 0.66);
}

.foot {
  display: flex;
  align-items: center;
  padding: 0 4px 2px;
  font-size: 10px;
  color: #a5b8c7;
}

.foot .tip {
  margin-left: auto;
}
</style>
