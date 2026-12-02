<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
  defineProps<{
    name?: string;
    size?: number;
    online?: boolean | null;
    src?: string | null;
    ring?: boolean;
  }>(),
  { name: '?', size: 36, online: null, src: null, ring: false }
);

const palettes = ['g0', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7'];

const initial = computed(() => (props.name || '?').trim().charAt(0).toUpperCase() || '?');

const color = computed(() => {
  let h = 0;
  const s = props.name || '';
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palettes[h % palettes.length];
});
</script>

<template>
  <span
    class="av"
    :class="[color, { ring }]"
    :style="{ width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.38) + 'px' }"
  >
    <img v-if="src" :src="src" class="av-img" alt="" />
    <template v-else>{{ initial }}</template>
    <i v-if="online !== null" class="dot" :class="{ off: !online }" />
  </span>
</template>

<style scoped>
.av-img {
  width: 100%;
  height: 100%;
  border-radius: 50%;
  object-fit: cover;
}
</style>
