<script setup lang="ts">
import { useRoute } from 'vue-router';
import Icon from './Icon.vue';
import Avatar from './Avatar.vue';
import SiteLogo from './SiteLogo.vue';
import { theme, toggleTheme } from '../theme';

withDefaults(
  defineProps<{
    brand?: boolean;
    user?: { displayName: string; username: string; avatar?: string | null } | null;
    items: { label: string; to: string; icon: string; badge?: number | string }[];
    title?: string;
  }>(),
  { brand: false, user: null, title: 'General' }
);

const route = useRoute();
const isActive = (to: string) => route.path === to.split('#')[0];
</script>

<template>
  <div class="card nav-card">
    <div v-if="!brand" class="me">
      <router-link to="/settings" class="me-link" title="账号与站点设置">
        <Avatar :name="user?.displayName || user?.username || '?'" :src="user?.avatar" :size="44" />
        <span class="me-txt">
          <b>{{ user?.displayName }}</b>
          <span>@{{ user?.username }}</span>
        </span>
      </router-link>
      <button
        class="theme-btn"
        :title="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'"
        @click="toggleTheme"
      >
        <Icon :name="theme === 'dark' ? 'moon' : 'sun'" :size="15" />
      </button>
    </div>

    <div v-else class="me">
      <SiteLogo :size="44" />
      <span class="me-txt"><b>welog</b><span>做着自己玩的博客</span></span>
    </div>

    <div class="eyebrow">{{ title }}</div>
    <nav>
      <router-link
        v-for="it in items"
        :key="it.label"
        :to="it.to"
        class="navi"
        :class="{ on: isActive(it.to) }"
      >
        <Icon :name="it.icon" />
        {{ it.label }}
        <span v-if="it.badge" class="n">{{ it.badge }}</span>
      </router-link>
    </nav>

    <div class="nav-foot">
      <slot name="foot" />
    </div>
  </div>
</template>

<style scoped>
.nav-card {
  padding: 20px;
  min-height: 430px;
  display: flex;
  flex-direction: column;
}

.me {
  display: flex;
  align-items: center;
  gap: 11px;
  margin-bottom: 22px;
  min-width: 0;
}

.me-link {
  display: flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  flex: 1;
  padding: 6px;
  margin: -6px 0 -6px -6px;
  border-radius: 16px;
  transition: background 0.15s ease;
}

.me-link:hover {
  background: rgba(255, 255, 255, 0.55);
}

.theme-btn {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #a9bccb;
}

.theme-btn:hover {
  color: #5f88a5;
  background: rgba(255, 255, 255, 0.6);
}

.logo-av {
  width: 44px;
  height: 44px;
  flex: none;
  border-radius: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(145deg, #5fcfec, #4e9be6 70%, #5a8fe6);
  box-shadow: 0 10px 22px rgba(78, 155, 230, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.4);
}

.me-txt {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.me-txt b {
  font-size: 15px;
  letter-spacing: 0.4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.me-txt span {
  font-size: 10px;
  color: var(--faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.eyebrow {
  margin: 0 0 10px 12px;
}

.nav-foot {
  margin-top: auto;
  padding-top: 18px;
  display: flex;
  gap: 8px;
}

.nav-foot :deep(.pill) {
  flex: 1;
}
</style>
