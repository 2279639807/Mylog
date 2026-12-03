<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';
import AppFooter from './components/AppFooter.vue';
import ToastHost from './components/ToastHost.vue';
import { loadSiteInfo, siteState } from './site';
import { useAuth } from './stores/auth';
import { connectSocket, disconnectSocket, onSocket } from './socket';
import { notify } from './toast';

const route = useRoute();
const router = useRouter();
const auth = useAuth();

/** 只有首页铺站点背景图，并且铺满整个页面（含页脚），避免底部出现硬边 */
const showSiteBg = computed(() => route.name === 'home' && !!siteState.background);

// 登录后在任何页面都保持一条 WebSocket，在线状态才准（不只是开工作台的人算在线）
watch(
  () => auth.user?.id,
  (id) => {
    if (id) connectSocket();
    else disconnectSocket();
  },
  { immediate: true }
);

/** 会话被顶掉（401 / WS 4001）时统一退回登录页 */
function onUnauthorized() {  if (!auth.user) return;
  auth.user = null;
  auth.kicked = true;
  const cur = router.currentRoute.value;
  if (cur.meta.auth) {
    void router.replace({ name: 'login', query: { kicked: '1', next: cur.fullPath } });
  }
}

/** 好友相关的实时提醒：不管在哪个页面，收到事件就弹 toast */
const offFriendSocket = onSocket((msg) => {
  if (msg?.type === 'friend_request' && msg.from) {
    notify.ok(`${msg.from.displayName || '有人'} 想加你为好友`);
  } else if (msg?.type === 'friend_accepted' && msg.by) {
    notify.ok(`${msg.by.displayName || '对方'} 接受了你的好友申请`);
  }
});

onMounted(() => {
  void loadSiteInfo();
  window.addEventListener('welog:unauthorized', onUnauthorized);
});

onBeforeUnmount(() => {
  offFriendSocket();
  window.removeEventListener('welog:unauthorized', onUnauthorized);
});
</script>

<template>
  <div
    class="shell"
    :class="{ 'with-site-bg': showSiteBg }"
    :style="showSiteBg ? { '--site-bg': `url(${siteState.background})` } : undefined"
  >
    <main class="main">
      <RouterView v-slot="{ Component }">
        <transition name="fade" mode="out-in">
          <component :is="Component" />
        </transition>
      </RouterView>
    </main>
    <AppFooter />
    <ToastHost />
  </div>
</template>

<style>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.18s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

/* 让页脚永远贴在页面最底部：内容不够高时也能落到底 */
.shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.shell.with-site-bg {
  background-image: linear-gradient(var(--home-veil), var(--home-veil-2)), var(--site-bg);
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
  background-attachment: fixed;
}

.main {
  flex: 1 0 auto;
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.main > * {
  flex: 1 0 auto;
  /* 关键：flex 子项的自动最小宽度是 min-content，宽页面会把布局撑出屏幕 */
  min-width: 0;
}
</style>
