import { ref } from 'vue';

export type Theme = 'light' | 'dark';

const KEY = 'welog-theme';

export const theme = ref<Theme>('light');

function apply() {
  document.documentElement.dataset.theme = theme.value;
}

export function initTheme() {
  const saved = localStorage.getItem(KEY) as Theme | null;
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  theme.value = saved === 'dark' || saved === 'light' ? saved : prefersDark ? 'dark' : 'light';
  apply();
}

export function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark';
  localStorage.setItem(KEY, theme.value);
  apply();
}
