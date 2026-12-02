<script setup lang="ts">
import { onMounted } from 'vue';
import Icon from './Icon.vue';
import { fmtTime } from '../music';
import { usePlayer } from '../stores/player';

const player = usePlayer();

onMounted(async () => {
  player.init();
  await player.loadMine();
});
</script>

<template>
  <div class="bgm" :title="`正在播放：${player.current.title}`">
    <button class="ico" :title="player.playing ? '暂停' : '播放'" @click="player.toggle()">
      <Icon :name="player.playing ? 'pause' : 'play'" :size="12" />
    </button>
    <span class="tt">{{ player.current.title }}</span>
    <span class="tm">{{ fmtTime(player.cur) }}</span>
    <button class="ico" title="下一首" @click="player.step(1)">
      <Icon name="next" :size="12" />
    </button>
  </div>
</template>

<style scoped>
.bgm {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 8px 0 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.62);
  border: 1px solid rgba(255, 255, 255, 0.9);
  box-shadow: 0 6px 16px rgba(90, 130, 170, 0.1);
  max-width: 260px;
}

.ico {
  width: 24px;
  height: 24px;
  flex: none;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #5f88a5;
  background: rgba(255, 255, 255, 0.8);
}

.ico:hover {
  color: var(--accent-d);
  background: #fff;
}

.tt {
  font-size: 10.5px;
  color: #4f6a80;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 96px;
}

.tm {
  font-size: 9px;
  color: #a5b8c7;
  font-variant-numeric: tabular-nums;
}
</style>
