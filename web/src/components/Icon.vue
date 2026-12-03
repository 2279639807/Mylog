<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 16 });

const icons: Record<string, string> = {
  doc: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  users:
    '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.4c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><path d="M16.6 5.8a3 3 0 0 1 0 5.8"/><path d="M18.6 14.6c1.8.7 3 2.3 3.4 4.6"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/>',
  globe:
    '<circle cx="12" cy="12" r="8.5"/><path d="M3.6 12h16.8M12 3.5c2.4 2.4 3.6 5.3 3.6 8.5S14.4 18.1 12 20.5C9.6 18.1 8.4 15.2 8.4 12S9.6 5.9 12 3.5z"/>',
  home: '<path d="M4 10.5L12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  edit: '<path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
  heart:
    '<path d="M12 20.5s-7.6-4.6-7.6-9.8A4.6 4.6 0 0 1 12 7.6a4.6 4.6 0 0 1 7.6 3.1c0 5.2-7.6 9.8-7.6 9.8z"/>',
  comment: '<path d="M20.5 11.5a8 8 0 0 1-11.6 7.1L3.5 20l1.5-5A8 8 0 1 1 20.5 11.5z"/>',
  send: '<path d="M4 12l16-7-7 16-2.2-6.2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>',
  download: '<path d="M12 3.5v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 20.5h15"/>',
  chevron: '<path d="M9 6l6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  image:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="M4 17l4.5-4 3.5 3 3-2.5 5 4"/>',
  tag: '<path d="M4 5.5h7l-1 13H4z"/><path d="M13.5 5.5H20l-1 13h-6z"/>',
  gear: '<circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.2M12 18.8V21M21 12h-2.2M5.2 12H3M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6M18.4 18.4l-1.6-1.6M7.2 7.2L5.6 5.6"/>',
  sliders:
    '<path d="M4 8h8M16 8h4M4 16h4M12 16h8"/><circle cx="14" cy="8" r="2.2"/><circle cx="10" cy="16" r="2.2"/>',
  logout:
    '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h9"/>',
  bell: '<path d="M18 8.5a6 6 0 1 0-12 0c0 5-2 6.5-2 6.5h16s-2-1.5-2-6.5z"/><path d="M10.5 19.5a1.8 1.8 0 0 0 3 0"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15.5H6.5A2.5 2.5 0 0 0 4 21z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
  arrow: '<path d="M5 12h13"/><path d="M12.5 5.5L19 12l-6.5 6.5"/>',
  back: '<path d="M19 12H6"/><path d="M11.5 5.5L5 12l6.5 6.5"/>',
  link: '<path d="M10.5 13.5a4.5 4.5 0 0 0 6.4 0l2.1-2.1a4.5 4.5 0 0 0-6.4-6.4l-1.1 1.1"/><path d="M13.5 10.5a4.5 4.5 0 0 0-6.4 0l-2.1 2.1a4.5 4.5 0 0 0 6.4 6.4l1.1-1.1"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h9a6 6 0 0 1 0 12h-1"/>',
  redo: '<path d="M15 7l5 5-5 5"/><path d="M20 12h-9a6 6 0 0 0 0 12h1"/>',
  quote: '<path d="M7 7h4v5a4 4 0 0 1-4 4"/><path d="M15 7h4v5a4 4 0 0 1-4 4"/>',
  list: '<path d="M9 7h11M9 12h11M9 17h11"/><circle cx="4.5" cy="7" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="17" r="1"/>',
  ordered: '<path d="M9 7h11M9 12h11M9 17h11"/><path d="M4 6h1v4M3.6 10h2.4"/><path d="M3.8 15.5c0-.6.5-1 1.1-1s1.1.4 1.1 1c0 1-2.2 2-2.2 3h2.2"/>',
  task: '<rect x="3.5" y="4.5" width="6" height="6" rx="1.6"/><path d="M5 7.5l1.4 1.4L8.6 6"/><path d="M12.5 7.5h8M12.5 16.5h8"/><rect x="3.5" y="13.5" width="6" height="6" rx="1.6"/>',
  hr: '<path d="M4 12h16"/><path d="M8 7h8M8 17h8" opacity=".35"/>',
  cover: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l4.5-4 3.5 3 3-2.5 5 4"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4l1.4-1.4M18 6l1.4-1.4"/>',
  moon: '<path d="M20.5 14.6A8.5 8.5 0 1 1 9.4 3.5a7 7 0 0 0 11.1 11.1z"/>',
  cloud:
    '<path d="M7.2 18.2a4 4 0 0 1-.4-8 5.4 5.4 0 0 1 10.4 1.2 3.5 3.5 0 0 1-.2 6.8z"/>',
  rain:
    '<path d="M7.2 14.6a3.8 3.8 0 0 1-.4-7.6 5.2 5.2 0 0 1 10 1.1 3.3 3.3 0 0 1-.2 6.5"/><path d="M8.4 17l-.9 2.4M12 17l-.9 2.4M15.6 17l-.9 2.4"/>',
  snow: '<path d="M12 3.5v17M4.6 7.8l14.8 8.4M19.4 7.8L4.6 16.2"/>',
  fog: '<path d="M4 8.5h16M6 12.5h12M4 16.5h16"/>',
  storm:
    '<path d="M7.2 13.6a3.8 3.8 0 0 1-.4-7.6 5.2 5.2 0 0 1 10 1.1 3.3 3.3 0 0 1-.4 6.5"/><path d="M12.6 12.5l-2.2 3.6h2.8l-1.4 3.4"/>',
  coin: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 10.2c0-1.1 1.1-1.9 2.5-1.9s2.5.8 2.5 1.9-1.1 1.8-2.5 1.8-2.5.8-2.5 1.9 1.1 1.9 2.5 1.9 2.5-.8 2.5-1.9"/>',
  rss: '<path d="M4.5 11.5a8.5 8.5 0 0 1 8.5 8.5"/><path d="M4.5 4.5a15.5 15.5 0 0 1 15.5 15.5"/><circle cx="5.6" cy="19" r="1.5" fill="currentColor" stroke="none"/>',
  play: '<path d="M8.5 5.4l10.2 6.1a.6.6 0 0 1 0 1L8.5 18.6a.6.6 0 0 1-.9-.5V5.9a.6.6 0 0 1 .9-.5z" fill="currentColor" stroke="none"/>',
  pause:
    '<rect x="8" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="12.6" y="5" width="3.4" height="14" rx="1.2" fill="currentColor" stroke="none"/>',
  prev: '<path d="M18.5 5.6v12.8L9.6 12z" fill="currentColor" stroke="none"/><path d="M6 5.6v12.8"/>',
  next: '<path d="M5.5 5.6v12.8L14.4 12z" fill="currentColor" stroke="none"/><path d="M18 5.6v12.8"/>',
  music:
    '<path d="M9 17.5V6.2l10-2v11.3"/><circle cx="6.3" cy="17.8" r="2.7"/><circle cx="16.3" cy="15.8" r="2.7"/>',
  upload: '<path d="M12 16.5V4.5"/><path d="M7.5 9L12 4.5 16.5 9"/><path d="M4.5 16.5v2a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2"/>',
  trash:
    '<path d="M5 7h14"/><path d="M9.5 7V5h5v2"/><path d="M6.5 7l.9 12.1a1.6 1.6 0 0 0 1.6 1.4h6a1.6 1.6 0 0 0 1.6-1.4L17.5 7"/><path d="M10.5 11v6M13.5 11v6"/>',
  wechat:
    '<path d="M9.6 4.6c3.4 0 6.1 2.1 6.1 4.8s-2.7 4.8-6.1 4.8c-.6 0-1.2-.1-1.8-.2l-2.9.9.9-2.4c-.9-.8-1.4-1.9-1.4-3.1 0-2.7 2.4-4.8 5.2-4.8z"/><path d="M15.2 10.4c2.7 0 4.9 1.8 4.9 4 0 1-.5 1.9-1.2 2.6l.7 2-2.4-.7c-.5.2-1.1.3-1.7.3-2.2 0-4-1.3-4.6-3"/>',
  xhs: '<rect x="4.5" y="4" width="15" height="16" rx="3.4"/><path d="M8.4 8.6h7.2M8.4 12h7.2M8.4 15.4h4.2"/>',
  instagram:
    '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="17" cy="7.1" r=".9" fill="currentColor" stroke="none"/>',
  youtube:
    '<rect x="3" y="6" width="18" height="12" rx="4"/><path d="M10.6 9.6l4.7 2.4-4.7 2.4z" fill="currentColor" stroke="none"/>',
  bilibili:
    '<rect x="3.5" y="7" width="17" height="11.5" rx="3.2"/><path d="M7.2 4.4L9.7 7M16.8 4.4L14.3 7"/><path d="M9.3 11.4v2.2M14.7 11.4v2.2"/>',
  github:
    '<path d="M15 22v-3.5a3.5 3.5 0 0 0-1-2.5c3-.3 5-1.6 5-5a4 4 0 0 0-1.1-2.8 3.7 3.7 0 0 0-.1-2.8s-1.2-.4-3.9 1.4a13 13 0 0 0-6.8 0C6.4 4.2 5.2 4.6 5.2 4.6a3.7 3.7 0 0 0-.1 2.8A4 4 0 0 0 4 10.2c0 3.4 2 4.7 5 5a3.5 3.5 0 0 0-1 2.5V22"/><path d="M9 19.5c-3 .9-3-1.5-4.2-2"/>',
};

const markup = computed(() => icons[props.name] ?? '');
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    v-html="markup"
  />
</template>
