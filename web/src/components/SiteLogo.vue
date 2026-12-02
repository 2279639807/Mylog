<script setup lang="ts">
import { computed } from 'vue';
import { siteState } from '../site';

const props = withDefaults(defineProps<{ size?: number; radius?: number }>(), {
  size: 44,
  radius: 0,
});

const boxStyle = computed(() => ({
  width: props.size + 'px',
  height: props.size + 'px',
  borderRadius: (props.radius || Math.round(props.size * 0.32)) + 'px',
}));

const hasIcon = computed(() => !!siteState.favicon);
</script>

<template>
  <span class="site-logo" :class="{ img: hasIcon }" :style="boxStyle">
    <img v-if="hasIcon" :src="siteState.favicon" alt="站点图标" />
    <svg v-else :width="Math.round(size * 0.55)" :height="Math.round(size * 0.55)" viewBox="0 0 24 24" fill="none">
      <path
        d="M3.6 16.4c3.2 0 3.8-6 8.4-6s5.2 6 8.4 6"
        stroke="#fff"
        stroke-width="2"
        stroke-linecap="round"
      />
      <circle cx="16.2" cy="7.6" r="1.9" fill="#fff" opacity=".92" />
    </svg>
  </span>
</template>

<style scoped>
.site-logo {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  background: linear-gradient(145deg, #5fcfec, #4e9be6 70%, #5a8fe6);
  box-shadow: 0 10px 22px rgba(78, 155, 230, 0.32), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}

.site-logo.img {
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 8px 20px rgba(60, 100, 140, 0.2), inset 0 0 0 1px rgba(255, 255, 255, 0.9);
}

.site-logo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
</style>
