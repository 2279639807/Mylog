<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

interface OnlineUser {
  id: number;
  displayName: string;
  avatar?: string | null;
}

const props = defineProps<{ users: OnlineUser[] }>();

const field = ref<HTMLElement | null>(null);
const orbs = ref<OnlineUser[]>([]);
const els = new Map<number, HTMLElement>();

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

const phys = new Map<number, Ball>();
const R = 22;
let w = 0;
let h = 0;
let raf = 0;
let last = 0;
let ro: ResizeObserver | null = null;

function measure() {
  if (!field.value) return;
  w = field.value.clientWidth;
  h = field.value.clientHeight;
}

function spawn(): Ball {
  const r = R;
  const x = r + Math.random() * Math.max(1, w - r * 2);
  const y = r + Math.random() * Math.max(1, h - r * 2);
  const speed = 45 + Math.random() * 55;
  const angle = Math.random() * Math.PI * 2;
  return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, r };
}

function setEl(id: number, el: Element | null) {
  if (el) els.set(id, el as HTMLElement);
  else els.delete(id);
}

function sync() {
  const list = props.users.slice(0, 8);
  orbs.value = list.map((u) => ({
    id: u.id,
    displayName: u.displayName,
    avatar: u.avatar ?? null,
  }));

  const alive = new Set(list.map((u) => u.id));
  for (const u of list) if (!phys.has(u.id)) phys.set(u.id, spawn());
  for (const id of [...phys.keys()]) if (!alive.has(id)) phys.delete(id);

  draw();
}

function draw() {
  for (const [id, p] of phys) {
    const el = els.get(id);
    if (!el) continue;
    el.style.transform = `translate3d(${p.x - p.r}px, ${p.y - p.r}px, 0)`;
  }
}

/** 每帧：碰到边框反弹 + 球与球之间弹性碰撞 */
function tick(t: number) {
  raf = requestAnimationFrame(tick);
  if (!last) last = t;
  const dt = Math.min(0.04, (t - last) / 1000);
  last = t;
  if (!w || !h) measure();
  if (!w || !h) return;

  for (const p of phys.values()) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    if (p.x - p.r < 0) {
      p.x = p.r;
      p.vx = Math.abs(p.vx);
    } else if (p.x + p.r > w) {
      p.x = w - p.r;
      p.vx = -Math.abs(p.vx);
    }
    if (p.y - p.r < 0) {
      p.y = p.r;
      p.vy = Math.abs(p.vy);
    } else if (p.y + p.r > h) {
      p.y = h - p.r;
      p.vy = -Math.abs(p.vy);
    }
  }

  const arr = [...phys.values()];
  for (let i = 0; i < arr.length; i++) {
    for (let j = i + 1; j < arr.length; j++) {
      const a = arr[i];
      const b = arr[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = a.r + b.r;
      if (dist === 0 || dist >= min) continue;

      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = (min - dist) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;

      const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (p > 0) {
        a.vx -= p * nx;
        a.vy -= p * ny;
        b.vx += p * nx;
        b.vy += p * ny;
      }
    }
  }

  draw();
}

watch(
  () => props.users,
  async () => {
    await nextTick();
    sync();
  },
  { deep: true }
);

onMounted(async () => {
  measure();
  sync();
  ro = new ResizeObserver(() => {
    measure();
    for (const p of phys.values()) {
      p.x = Math.min(Math.max(p.x, p.r), Math.max(p.r, w - p.r));
      p.y = Math.min(Math.max(p.y, p.r), Math.max(p.r, h - p.r));
    }
    draw();
  });
  if (field.value) ro.observe(field.value);
  raf = requestAnimationFrame(tick);
});

onBeforeUnmount(() => {
  cancelAnimationFrame(raf);
  ro?.disconnect();
});
</script>

<template>
  <div ref="field" class="orb-field">
    <div
      v-for="o in orbs"
      :key="o.id"
      :ref="(el) => setEl(o.id, el as Element | null)"
      class="orb"
      :title="o.displayName"
    >
      <img v-if="o.avatar" :src="o.avatar" :alt="o.displayName" draggable="false" />
      <span v-else class="ini">{{ o.displayName.slice(0, 1) }}</span>
    </div>

    <p v-if="!orbs.length" class="none">现在还没有人在线飘着</p>
  </div>
</template>

<style scoped>
.orb-field {
  position: relative;
  height: 168px;
  margin: 4px 0 12px;
  border-radius: 18px;
  overflow: hidden;
  background: radial-gradient(
    120% 120% at 20% 10%,
    rgba(255, 255, 255, 0.75),
    rgba(255, 255, 255, 0.28)
  );
  border: 1px solid rgba(255, 255, 255, 0.7);
}

.orb {
  position: absolute;
  left: 0;
  top: 0;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(140deg, #9fd8f5, #5aa9e6);
  border: 2px solid rgba(255, 255, 255, 0.92);
  box-shadow: 0 8px 18px rgba(60, 110, 150, 0.22);
  will-change: transform;
  pointer-events: none;
}

.orb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.orb .ini {
  font-size: 15px;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.none {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  color: #9fb4c5;
}

@media (prefers-reduced-motion: reduce) {
  .orb {
    will-change: auto;
  }
}
</style>
