<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api';
import { notify } from '../toast';
import { useAuth } from '../stores/auth';
import Icon from '../components/Icon.vue';

interface Photo {
  id: number;
  url: string;
  x: number;
  y: number;
  rotate: number;
  z: number;
  note: string;
  noteAt: string | null;
  createdAt: string;
}

const max = ref(15);

const router = useRouter();
const auth = useAuth();

const photos = ref<Photo[]>([]);
const editable = ref(false);
const loaded = ref(false);
const editing = ref(false);
const busy = ref(false);
const boardEl = ref<HTMLElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const noteInput = ref<HTMLTextAreaElement | null>(null);

const focusedId = ref<number | null>(null);
const editingNote = ref(false);
const noteDraft = ref('');

const focused = computed(() => photos.value.find((p) => p.id === focusedId.value) ?? null);
const isFull = computed(() => photos.value.length >= max.value);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/* ---------------- 读取 / 上传 / 删除 ---------------- */

async function load() {
  try {
    const data = await api.get<{ photos: Photo[]; editable: boolean; max?: number }>(
      '/photos?limit=200'
    );
    max.value = data.max ?? 15;
    photos.value = data.photos;
    editable.value = data.editable;
  } catch (e: any) {
    notify.err(e?.message ?? '照片墙加载失败');
  } finally {
    loaded.value = true;
  }
}

async function compress(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const maxWidth = 900;
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.84));
    if (!blob) return file;
    return new File([blob], 'photo.webp', { type: 'image/webp' });
  } catch {
    return file;
  }
}

async function onPick(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = '';
  if (!files.length) return;

  busy.value = true;
  try {
    for (const file of files) {
      if (photos.value.length >= max.value) {
        notify.err(`照片墙最多 ${max.value} 张`);
        break;
      }
      const fd = new FormData();
      fd.append('file', await compress(file));
      const res = await fetch('/api/uploads', { method: 'POST', body: fd, credentials: 'include' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || '上传失败');
      const photo = await api.post<Photo>('/photos', { url: data.url });
      photos.value.push(photo);
    }
  } catch (e: any) {
    notify.err(e?.message ?? '上传失败');
  } finally {
    busy.value = false;
  }
}

async function remove(p: Photo) {
  if (!confirm('把这张照片从墙上取下来？')) return;
  try {
    await api.del(`/photos/${p.id}`);
    photos.value = photos.value.filter((x) => x.id !== p.id);
    if (focusedId.value === p.id) focusedId.value = null;
  } catch (e: any) {
    notify.err(e?.message ?? '删除失败');
  }
}

/* ---------------- 拖动 ---------------- */

let topZ = 0;
let drag:
  | {
      p: Photo;
      el: HTMLElement;
      rect: DOMRect;
      startX: number;
      startY: number;
      ox: number;
      oy: number;
      maxX: number;
      maxY: number;
      moved: boolean;
    }
  | null = null;

function onPointerDown(e: PointerEvent, p: Photo) {
  if (e.button !== 0) return;
  const el = e.currentTarget as HTMLElement;
  const board = boardEl.value;
  if (!board) return;

  const rect = board.getBoundingClientRect();
  const maxX = 100 - (el.offsetWidth / rect.width) * 100;
  const maxY = 100 - (el.offsetHeight / rect.height) * 100;

  topZ = Math.max(topZ, ...photos.value.map((x) => x.z || 0)) + 1;
  p.z = topZ;

  drag = {
    p,
    el,
    rect,
    startX: e.clientX,
    startY: e.clientY,
    ox: p.x,
    oy: p.y,
    maxX: Math.max(0, maxX),
    maxY: Math.max(0, maxY),
    moved: false,
  };
  el.classList.add('grab');
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
}

function onPointerMove(e: PointerEvent) {
  if (!drag) return;
  const dx = e.clientX - drag.startX;
  const dy = e.clientY - drag.startY;
  if (!drag.moved && Math.hypot(dx, dy) < 4) return;
  drag.moved = true;
  drag.el.classList.add('dragging');
  drag.p.x = Math.round(clamp(drag.ox + (dx / drag.rect.width) * 100, 0, drag.maxX) * 100) / 100;
  drag.p.y = Math.round(clamp(drag.oy + (dy / drag.rect.height) * 100, 0, drag.maxY) * 100) / 100;
}

async function onPointerUp() {
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerUp);
  if (!drag) return;

  const { p, el, moved } = drag;
  drag = null;
  el.classList.remove('grab', 'dragging');

  if (!moved) {
    focusedId.value = p.id;
    return;
  }

  try {
    await api.patch(`/photos/${p.id}`, { x: p.x, y: p.y, z: p.z });
  } catch (e: any) {
    notify.err(e?.message ?? '位置保存失败');
  }
}

/* ---------------- 聚焦 / 备注 ---------------- */

watch(focusedId, (id) => {
  editingNote.value = false;
  noteDraft.value = photos.value.find((p) => p.id === id)?.note ?? '';
});

function startNote() {
  if (!editable.value || !focused.value) return;
  editingNote.value = true;
  noteDraft.value = focused.value.note;
  void nextTick(() => noteInput.value?.focus());
}

async function saveNote() {
  if (!focused.value) return;
  const text = noteDraft.value.trim();
  editingNote.value = false;
  if (text === focused.value.note) return;
  try {
    const updated = await api.patch<Photo>(`/photos/${focused.value.id}`, { note: text });
    photos.value = photos.value.map((p) => (p.id === updated.id ? updated : p));
  } catch (e: any) {
    notify.err(e?.message ?? '备注保存失败');
  }
}

function step(dir: number) {
  if (!photos.value.length) return;
  const i = photos.value.findIndex((p) => p.id === focusedId.value);
  const next = (i + dir + photos.value.length) % photos.value.length;
  focusedId.value = photos.value[next].id;
}

function onKey(e: KeyboardEvent) {
  if (!focusedId.value) return;
  if (e.key === 'Escape') focusedId.value = null;
  if (e.key === 'ArrowRight') step(1);
  if (e.key === 'ArrowLeft') step(-1);
}

function fmtStamp(v: string | null) {
  if (!v) return '';
  const d = new Date(v.includes('T') ? v : v.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function toggleEdit() {
  editing.value = !editing.value;
  if (editing.value) focusedId.value = null;
}

function pickFirst() {
  if (editable.value && photos.value.length < max.value) fileInput.value?.click();
}

function goBack() {
  router.push('/dashboard');
}

onMounted(async () => {
  if (!auth.ready) await auth.fetchMe();
  await load();
  window.addEventListener('keydown', onKey);
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('pointermove', onPointerMove);
  window.removeEventListener('pointerup', onPointerUp);
  window.removeEventListener('pointercancel', onPointerUp);
});
</script>

<template>
  <div class="wallpage">
    <header class="bar">
      <button class="back" title="回工作台" @click="goBack"><Icon name="back" :size="15" /></button>
      <div class="ttl">
        <b>照片墙</b>
        <span>{{ photos.length }} / {{ max }} 张</span>
      </div>
      <div class="sp">
        <button v-if="editing" class="pill ghost small" :disabled="busy || isFull" @click="fileInput?.click()">
          <Icon name="plus" :size="12" /> {{ busy ? '上传中…' : '添加照片' }}
        </button>
        <button class="pill" :class="editing ? 'primary' : 'ghost'" @click="toggleEdit">
          {{ editing ? '完成' : '编辑' }}
        </button>
      </div>
    </header>

    <div ref="boardEl" class="board" :class="{ editing }">
      <div
        v-for="(p, i) in photos"
        :key="p.id"
        class="ph"
        :style="{
          left: p.x + '%',
          top: p.y + '%',
          zIndex: p.z || i + 1,
          '--rot': `${p.rotate}deg`,
        }"
        @pointerdown.prevent="onPointerDown($event, p)"
      >
        <img :src="p.url" :alt="p.note || '照片'" draggable="false" loading="lazy" />
        <span v-if="p.note" class="note-dot"><Icon name="tag" :size="9" /></span>
        <button v-if="editing" class="kill" title="取下来" @pointerdown.stop @click.stop="remove(p)">
          <Icon name="x" :size="10" />
        </button>
      </div>

      <div v-if="!photos.length && loaded" class="hollow">
        <div class="hollow-card" :class="{ clickable: editable }" @click="pickFirst">
          <span class="plus"><Icon name="plus" :size="26" /></span>
          <b>墙上还没有照片</b>
          <span v-if="editable">点这里贴第一张，最多 {{ max }} 张</span>
          <span v-else>等主人贴点东西上来</span>
        </div>
      </div>

    </div>

    <footer class="hint">
      <span v-if="editing">编辑模式：点照片右上角的 × 取下来 · 拖动能换位置</span>
      <span v-else>拖动照片可以换位置 · 点一下看大图和备注</span>
      <router-link to="/dashboard" class="to-dash">回工作台</router-link>
    </footer>

    <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onPick" />

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="focused" class="focus" @click.self="focusedId = null">
          <button class="nav prev" @click.stop="step(-1)"><Icon name="chevron" :size="16" class="flip" /></button>

          <div class="shot">
            <img :src="focused.url" :alt="focused.note || '照片'" />
          </div>

          <div class="memo">
            <div class="memo-top">
              <time>{{ fmtStamp(focused.noteAt || focused.createdAt) }}</time>
              <button
                v-if="editable && !editingNote"
                class="memo-edit"
                title="编辑备注"
                @click="startNote"
              >
                <Icon name="edit" :size="11" />
              </button>
            </div>
            <textarea
              v-if="editingNote"
              ref="noteInput"
              v-model="noteDraft"
              class="memo-input"
              maxlength="500"
              placeholder="写点什么…"
              @blur="saveNote"
              @keydown.ctrl.enter.prevent="saveNote"
            />
            <p v-else class="memo-text" :class="{ clickable: editable }" @click="startNote">
              {{ focused.note || (editable ? '点这里写一句备注…' : '没有备注') }}
            </p>
            <span v-if="editingNote" class="memo-hint">Ctrl + Enter 保存，点别处也会保存</span>
          </div>

          <button class="nav next" @click.stop="step(1)"><Icon name="chevron" :size="16" /></button>
          <button class="shut" @click.stop="focusedId = null"><Icon name="x" :size="16" /></button>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.wallpage {
  padding: 26px 34px 18px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

/* ---------- 顶部胶囊 ---------- */
.bar {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  align-self: flex-start;
  height: 54px;
  padding: 0 12px 0 8px;
  border-radius: 20px;
  background: var(--glass-3);
  border: 1px solid var(--line);
  box-shadow: var(--sh-s);
  -webkit-backdrop-filter: blur(20px) saturate(150%);
  backdrop-filter: blur(20px) saturate(150%);
}

.back {
  width: 38px;
  height: 38px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #6f8699;
  background: rgba(255, 255, 255, 0.55);
}

.back:hover {
  color: var(--accent-d);
  background: #fff;
}

.ttl {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding-right: 6px;
}

.ttl b {
  font-size: 14px;
  font-weight: 600;
}

.ttl span {
  font-size: 10.5px;
  color: var(--faint);
}

.sp {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-left: 12px;
  margin-left: 8px;
  border-left: 1px solid rgba(150, 180, 205, 0.22);
}

.pill.small {
  height: 32px;
  padding: 0 12px;
  font-size: 11.5px;
}

.pill.ghost {
  background: rgba(255, 255, 255, 0.7);
  color: #557085;
}

.pill.ghost:hover {
  background: #fff;
}

.pill.ghost:disabled {
  opacity: 0.5;
}

/* ---------- 照片台 ---------- */
.board {
  position: relative;
  flex: 1;
  min-height: 66vh;
  margin-top: 6px;
}

.board.editing {
  border-radius: 26px;
  background: rgba(255, 255, 255, 0.16);
  outline: 1px dashed rgba(120, 160, 195, 0.38);
  outline-offset: 10px;
}

.ph {
  position: absolute;
  width: clamp(132px, 12.8vw, 204px);
  padding: 7px;
  background: #fff;
  border-radius: 3px;
  box-shadow: 0 20px 40px rgba(30, 60, 92, 0.22), 0 2px 5px rgba(30, 60, 92, 0.14);
  transform: rotate(var(--rot));
  transition: transform 0.18s ease, box-shadow 0.2s ease;
  touch-action: none;
  cursor: grab;
  user-select: none;
  -webkit-user-select: none;
}

.ph:hover {
  transform: rotate(var(--rot)) translateY(-6px) scale(1.03);
  box-shadow: 0 30px 56px rgba(30, 60, 92, 0.28), 0 3px 8px rgba(30, 60, 92, 0.16);
}

.ph.grab {
  cursor: grabbing;
}

.ph.dragging {
  transition: none;
  transform: rotate(calc(var(--rot) * 0.5)) scale(1.05);
  box-shadow: 0 40px 70px rgba(30, 60, 92, 0.34);
}

.ph img {
  display: block;
  width: 100%;
  height: auto;
  max-height: 300px;
  object-fit: cover;
  border-radius: 1px;
  background: #eef3f8;
  pointer-events: none;
}

.note-dot {
  position: absolute;
  left: 11px;
  bottom: 11px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #8b7a3a;
  background: rgba(247, 234, 169, 0.94);
  box-shadow: 0 2px 6px rgba(60, 50, 10, 0.18);
}

.kill {
  position: absolute;
  top: -9px;
  right: -9px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: #e2696f;
  box-shadow: 0 6px 14px rgba(200, 60, 70, 0.36);
  z-index: 1000;
}

.kill:hover {
  background: #d4535a;
}

.hollow {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}

.hollow-card {
  pointer-events: auto;
  width: min(380px, 84%);
  padding: 46px 30px;
  border-radius: 22px;
  border: 1.5px dashed rgba(120, 160, 195, 0.5);
  background: rgba(255, 255, 255, 0.55);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
  box-shadow: 0 18px 44px rgba(80, 116, 152, 0.09);
  transition: background 0.2s ease, transform 0.2s ease, border-color 0.2s ease;
}

.hollow-card.clickable {
  cursor: pointer;
}

.hollow-card.clickable:hover {
  background: rgba(255, 255, 255, 0.82);
  border-color: rgba(94, 196, 226, 0.65);
  transform: translateY(-2px);
}

.hollow-card .plus {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #6fd4ee, #4e9be6);
  box-shadow: 0 14px 28px rgba(76, 168, 214, 0.32);
  margin-bottom: 4px;
}

.hollow-card b {
  font-size: 14px;
  color: #4f6b81;
}

.hollow-card span:last-child {
  font-size: 12px;
  color: #90a6b7;
}

.err {
  position: absolute;
  left: 50%;
  bottom: 0;
  transform: translateX(-50%);
  padding: 7px 14px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.92);
  color: #d9536a;
  font-size: 11.5px;
  box-shadow: var(--sh-s);
}

.hint {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 6px 0 2px;
  font-size: 11px;
  color: #97abba;
}

.hint .to-dash {
  color: #7fa2b9;
}

.hint .to-dash:hover {
  color: var(--accent-d);
}

/* ---------- 聚焦大图 ---------- */
.focus {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 34px;
  padding: 5vh 6vw;
  background: rgba(223, 236, 247, 0.62);
  -webkit-backdrop-filter: blur(24px) saturate(130%);
  backdrop-filter: blur(24px) saturate(130%);
}

.shot {
  max-width: min(58vw, 760px);
  max-height: 84vh;
  padding: 12px;
  background: #fff;
  border-radius: 3px;
  box-shadow: 0 40px 90px rgba(10, 25, 40, 0.5);
  transform: rotate(-0.6deg);
}

.shot img {
  display: block;
  max-width: 100%;
  max-height: calc(84vh - 24px);
  object-fit: contain;
  border-radius: 1px;
}

.memo {
  width: 250px;
  flex: none;
  padding: 16px 16px 18px;
  border-radius: 3px;
  background: #f7eaa9;
  box-shadow: 0 24px 50px rgba(10, 25, 40, 0.4);
  transform: rotate(1.4deg);
}

.memo-top {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}

.memo time {
  font-size: 10.5px;
  letter-spacing: 0.02em;
  color: #9a8a4e;
}

.memo-edit {
  margin-left: auto;
  width: 20px;
  height: 20px;
  border-radius: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #9a8a4e;
  background: rgba(255, 255, 255, 0.35);
}

.memo-edit:hover {
  background: rgba(255, 255, 255, 0.7);
  color: #6c5f33;
}

.memo-text {
  min-height: 92px;
  font-size: 12.5px;
  line-height: 1.95;
  color: #6c5f33;
  white-space: pre-wrap;
  word-break: break-word;
}

.memo-text.clickable {
  cursor: text;
}

.memo-input {
  display: block;
  width: calc(100% + 12px);
  min-height: 108px;
  margin: -6px;
  padding: 6px;
  border: 0;
  border-radius: 4px;
  outline: 1px dashed rgba(150, 130, 60, 0.5);
  resize: none;
  background: rgba(255, 255, 255, 0.42);
  font-size: 12.5px;
  line-height: 1.95;
  color: #5d512c;
}

.memo-hint {
  display: block;
  margin-top: 8px;
  font-size: 9.5px;
  color: rgba(110, 95, 50, 0.7);
}

.nav {
  width: 42px;
  height: 42px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #5a758c;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.9);
  box-shadow: var(--sh-s);
}

.nav:hover {
  background: #fff;
  color: var(--accent-d);
}

.nav .flip {
  transform: scaleX(-1);
}

.shut {
  position: absolute;
  top: 22px;
  right: 26px;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #5a758c;
  background: rgba(255, 255, 255, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.9);
  box-shadow: var(--sh-s);
}

.shut:hover {
  background: #fff;
  color: #d9536a;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.18s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@media (max-width: 900px) {
  .wallpage {
    padding: 18px 16px 14px;
  }

  .ph {
    width: 104px;
  }

  .focus {
    flex-direction: column;
    gap: 18px;
    padding: 60px 20px 24px;
    overflow-y: auto;
  }

  .shot {
    max-width: 100%;
    max-height: none;
  }

  .shot img {
    max-height: 54vh;
  }

  .memo {
    width: min(340px, 100%);
  }

  .nav {
    display: none;
  }
}
</style>
