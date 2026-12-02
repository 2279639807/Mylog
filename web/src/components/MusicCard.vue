<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api } from '../api';
import Icon from './Icon.vue';
import { AUDIO_EXT, AUDIO_HINT, fmtTime, sniffAudio, type Track } from '../music';
import { usePlayer } from '../stores/player';
import { notify } from '../toast';

const player = usePlayer();

const listOpen = ref(false);
const busy = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const barEl = ref<HTMLElement | null>(null);

function seek(ev: MouseEvent) {
  if (!barEl.value) return;
  const rect = barEl.value.getBoundingClientRect();
  player.seek((ev.clientX - rect.left) / rect.width);
}

async function onPick(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  if (!AUDIO_EXT.includes(ext)) {
    notify.err(`只支持 ${AUDIO_EXT.join(' / ')} 格式`);
    return;
  }
  const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
  if (!sniffAudio(ext, head)) {
    notify.err('这个文件不是有效的音频，已拒绝上传');
    return;
  }
  if (file.size > 10 * 1024 * 1024) {
    notify.err('歌曲不能超过 10MB');
    return;
  }

  busy.value = true;
  try {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/uploads/audio', { method: 'POST', body: fd, credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '上传失败');

    const title = String(data.name || file.name.replace(/\.[^.]+$/, '')).slice(0, 60);
    const song = await api.post<{ id: number; title: string; url: string }>('/songs', {
      url: data.url,
      title,
      size: data.size,
    });

    player.addTrack({
      id: `u${song.id}`,
      songId: song.id,
      title: song.title,
      artist: '我上传的',
      url: song.url,
      own: true,
    });
    listOpen.value = true;
  } catch (e: any) {
    notify.err(e?.message ?? '上传失败');
  } finally {
    busy.value = false;
  }
}

async function removeSong(t: Track) {
  if (!t.songId) return;
  if (!confirm(`从播放列表里删掉《${t.title}》？`)) return;
  try {
    await player.remove(t);
  } catch (e: any) {
    notify.err(e?.message ?? '删除失败');
  }
}

onMounted(async () => {
  player.init();
  await player.loadMine();
});
</script>

<template>
  <section class="card music">
    <div class="head">
      <b>写作 BGM</b>
      <span class="chip">{{ player.tracks.length }} 首</span>
      <button
        class="up"
        :disabled="busy"
        :title="`上传自己的歌（${AUDIO_HINT}）`"
        @click="fileInput?.click()"
      >
        <Icon name="upload" :size="13" /> {{ busy ? '上传中' : '上传' }}
      </button>
    </div>

    <div class="now">
      <div class="cover" :class="['c' + (Math.max(0, player.index) % 3), { on: player.playing }]">
        <span v-if="player.playing" class="eq"><i /><i /><i /></span>
        <Icon v-else name="music" :size="17" />
      </div>
      <div class="meta">
        <b :title="player.current.title">{{ player.current.title }}</b>
        <span>{{ player.current.artist }}</span>
      </div>
    </div>

    <div ref="barEl" class="track" @click="seek">
      <div class="fill" :style="{ width: player.pct + '%' }" />
      <span class="knob" :style="{ left: player.pct + '%' }" />
    </div>
    <div class="times">
      <span>{{ fmtTime(player.cur) }}</span>
      <span>{{ fmtTime(player.dur) }}</span>
    </div>

    <div class="ctrl">
      <button class="side" title="上一首" @click="player.step(-1)">
        <Icon name="prev" :size="13" />
      </button>
      <button class="play" :title="player.playing ? '暂停' : '播放'" @click="player.toggle()">
        <Icon :name="player.playing ? 'pause' : 'play'" :size="15" />
      </button>
      <button class="side" title="下一首" @click="player.step(1)">
        <Icon name="next" :size="13" />
      </button>
      <button class="side listbtn" :class="{ on: listOpen }" title="播放列表" @click="listOpen = !listOpen">
        <Icon name="list" :size="13" />
      </button>
    </div>

    <div v-if="listOpen" class="list">
      <button
        v-for="t in player.tracks"
        :key="t.id"
        class="item"
        :class="{ on: t.id === player.currentId }"
        @click="player.load(t, true)"
      >
        <span class="dot" />
        <span class="tt">{{ t.title }}</span>
        <span class="by">{{ t.own ? '我的' : '内置' }}</span>
        <span v-if="t.own" class="del" title="删除" @click.stop="removeSong(t)">
          <Icon name="x" :size="10" />
        </span>
      </button>
    </div>

    <p class="hint">支持 MP3 / M4A / OGG / WAV / FLAC，≤ 10MB</p>
    <input ref="fileInput" type="file" accept="audio/*,.m4a,.flac" hidden @change="onPick" />
  </section>
</template>

<style scoped>
.music {
  padding: 16px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.head {
  display: flex;
  align-items: center;
  gap: 7px;
}

.head b {
  font-size: 12.5px;
  font-weight: 600;
}

.head .up {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 4px 8px;
  border-radius: 9px;
  font-size: 10px;
  color: #6b8aa3;
  background: rgba(255, 255, 255, 0.6);
}

.head .up:hover {
  color: var(--accent-d);
  background: #fff;
}

.head .up:disabled {
  opacity: 0.6;
}

.now {
  display: flex;
  align-items: center;
  gap: 10px;
}

.cover {
  position: relative;
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.92);
  box-shadow: 0 8px 18px rgba(70, 120, 160, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.45);
  overflow: hidden;
}

.cover.c0 {
  background: linear-gradient(140deg, #9fd8f5, #5aa9e6);
}

.cover.c1 {
  background: linear-gradient(140deg, #a8e3d4, #5fbfae);
}

.cover.c2 {
  background: linear-gradient(140deg, #c9c2f0, #7f8fe0);
}

.eq {
  display: flex;
  align-items: flex-end;
  gap: 2.5px;
  height: 16px;
}

.eq i {
  width: 3px;
  border-radius: 2px;
  background: #fff;
  animation: bounce 0.9s ease-in-out infinite;
}

.eq i:nth-child(1) {
  height: 60%;
  animation-delay: 0s;
}

.eq i:nth-child(2) {
  height: 100%;
  animation-delay: 0.18s;
}

.eq i:nth-child(3) {
  height: 45%;
  animation-delay: 0.36s;
}

@keyframes bounce {
  0%,
  100% {
    transform: scaleY(0.55);
  }
  50% {
    transform: scaleY(1);
  }
}

.meta {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.meta b {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta span {
  font-size: 9.5px;
  color: var(--faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.track {
  position: relative;
  height: 12px;
  display: flex;
  align-items: center;
  cursor: pointer;
}

.track::before {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  height: 3px;
  border-radius: 999px;
  background: rgba(140, 175, 205, 0.25);
}

.fill {
  position: absolute;
  left: 0;
  height: 3px;
  border-radius: 999px;
  background: linear-gradient(90deg, #6fd4ee, #4e9be6);
}

.knob {
  position: absolute;
  width: 8px;
  height: 8px;
  margin-left: -4px;
  border-radius: 50%;
  background: #fff;
  border: 1px solid rgba(78, 155, 230, 0.6);
  box-shadow: 0 2px 6px rgba(78, 155, 230, 0.35);
  pointer-events: none;
}

.times {
  display: flex;
  justify-content: space-between;
  margin-top: -6px;
  font-size: 9px;
  color: #a5b8c7;
}

.ctrl {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.ctrl .side {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #7f9aae;
  background: rgba(255, 255, 255, 0.55);
}

.ctrl .side:hover {
  color: var(--accent-d);
  background: #fff;
}

.ctrl .side.on {
  color: var(--accent-d);
  background: #fff;
}

.ctrl .play {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #65d3ed, #4c9fe4);
  box-shadow: 0 10px 22px rgba(76, 168, 214, 0.34);
}

.ctrl .play:hover {
  filter: brightness(1.04);
}

.list {
  max-height: 148px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 4px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.45);
}

.item {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 8px;
  border-radius: 8px;
  text-align: left;
  font-size: 10.5px;
  color: #5d768a;
}

.item:hover {
  background: rgba(255, 255, 255, 0.8);
}

.item.on {
  background: rgba(255, 255, 255, 0.95);
  color: var(--ink-2);
  font-weight: 600;
}

.item .dot {
  width: 5px;
  height: 5px;
  flex: none;
  border-radius: 50%;
  background: #b9cbd8;
}

.item.on .dot {
  background: #4fc3e3;
  box-shadow: 0 0 0 3px rgba(79, 195, 227, 0.2);
}

.item .tt {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item .by {
  font-size: 8.5px;
  color: #a9bccb;
  flex: none;
}

.item .del {
  display: flex;
  color: #b9c9d5;
  flex: none;
}

.item .del:hover {
  color: #d9536a;
}

.err {
  font-size: 10px;
  color: #d9536a;
  line-height: 1.6;
}

.hint {
  font-size: 9px;
  color: #b1c2cf;
  text-align: center;
}
</style>
