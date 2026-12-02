<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { api } from '../api';
import Icon from './Icon.vue';

const props = withDefaults(defineProps<{ chip?: string }>(), { chip: '' });

const now = ref(new Date());
let timer = 0;

interface Weather {
  ok: boolean;
  temp?: number;
  code?: number;
  isDay?: boolean;
}

const weather = ref<Weather | null>(null);

function position(): Promise<{ lat: number; lon: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => resolve(null),
      { timeout: 4000, maximumAge: 30 * 60 * 1000 }
    );
  });
}

async function loadWeather() {
  try {
    const pos = await position();
    const qs = pos ? `?lat=${pos.lat.toFixed(3)}&lon=${pos.lon.toFixed(3)}` : '';
    const data = await api.get<Weather>('/weather' + qs);
    weather.value = data.ok ? data : null;
  } catch {
    weather.value = null;
  }
}

onMounted(() => {
  timer = window.setInterval(() => (now.value = new Date()), 1000);
  void loadWeather();
});
onBeforeUnmount(() => clearInterval(timer));

const hh = computed(() => String(now.value.getHours()).padStart(2, '0'));
const mm = computed(() => String(now.value.getMinutes()).padStart(2, '0'));

const dateText = computed(() => {
  const d = now.value;
  const week = '日一二三四五六'[d.getDay()];
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日 · 周${week}`;
});

/** WMO 天气码 → 图标 + 中文 */
const wx = computed(() => {
  const c = weather.value?.code ?? -1;
  const day = weather.value?.isDay !== false;
  if (c === 0) return { icon: day ? 'sun' : 'moon', text: '晴' };
  if (c === 1 || c === 2) return { icon: 'cloud', text: '多云' };
  if (c === 3) return { icon: 'cloud', text: '阴' };
  if (c === 45 || c === 48) return { icon: 'fog', text: '雾' };
  if (c >= 51 && c <= 57) return { icon: 'rain', text: '毛毛雨' };
  if (c >= 61 && c <= 67) return { icon: 'rain', text: '下雨' };
  if (c >= 71 && c <= 77) return { icon: 'snow', text: '下雪' };
  if (c >= 80 && c <= 82) return { icon: 'rain', text: '阵雨' };
  if (c >= 85 && c <= 86) return { icon: 'snow', text: '阵雪' };
  if (c >= 95) return { icon: 'storm', text: '雷雨' };
  return { icon: 'cloud', text: '多云' };
});
</script>

<template>
  <div class="card clock">
    <div class="t">{{ hh }}:{{ mm }}</div>
    <div class="d">{{ dateText }}</div>
    <div v-if="weather" class="wx">
      <Icon :name="wx.icon" :size="14" />
      <b>{{ weather.temp }}°</b>
      <span>{{ wx.text }}</span>
    </div>
    <span v-if="chip" class="chip mint badge">{{ chip }}</span>
  </div>
</template>

<style scoped>
.clock {
  padding: 16px 18px;
  min-height: 126px;
}

.t {
  font-family: 'Segoe UI', 'Microsoft YaHei UI', sans-serif;
  font-size: 42px;
  line-height: 1;
  letter-spacing: 1px;
  color: #5e8098;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.d {
  margin-top: 10px;
  font-size: 10.5px;
  color: #8fa9bc;
  letter-spacing: 0.4px;
}

.wx {
  margin-top: 10px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px 4px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.55);
  color: #5f88a5;
  font-size: 11px;
}

.wx b {
  font-size: 12px;
  font-weight: 600;
  color: #40617a;
}

.wx span {
  color: #7c93a6;
}

.badge {
  position: absolute;
  right: 16px;
  top: 16px;
}
</style>
