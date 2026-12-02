<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useAuth } from '../stores/auth';
import { api, fmtDate, type PostItem } from '../api';
import { theme, toggleTheme } from '../theme';
import { socialIcon } from '../socials';
import { onSocket } from '../socket';
import { notify } from '../toast';
import NavCard from '../components/NavCard.vue';
import ClockCard from '../components/ClockCard.vue';
import CalendarCard from '../components/CalendarCard.vue';
import OnlineBubbles from '../components/OnlineBubbles.vue';
import SiteLogo from '../components/SiteLogo.vue';
import PointsShop from '../components/PointsShop.vue';
import Avatar from '../components/Avatar.vue';
import Icon from '../components/Icon.vue';

const auth = useAuth();

const stats = ref({ posts: 0, users: 0, likes: 0, online: 0 });
const site = ref({
  name: 'welog',
  description: '把想法写下来，和同好聊一聊',
  icp: '',
  footer: '',
  socials: [] as { type: string; label: string; url: string }[],
  background: '',
});
const posts = ref<PostItem[]>([]);
const loaded = ref(false);

const navItems = computed(() => [
  { label: '首页', to: '/', icon: 'home' },
  { label: '全部文章', to: '/posts', icon: 'doc' },
  { label: '好友与聊天', to: '/friends', icon: 'users' },
  { label: '关于 welog', to: '/about', icon: 'info' },
]);

const socialIconOf = socialIcon;

const online = ref<{ id: number; displayName: string; avatar?: string | null }[]>([]);
const onlineCount = ref(0);
let pollTimer = 0;
let debounce = 0;
let offSocket: (() => void) | null = null;

async function loadOnline() {
  try {
    const res = await api.get<{ count: number; users: typeof online.value }>('/online');
    onlineCount.value = res.count;
    online.value = res.users;
  } catch {
    /* 网络抖动就先用上一次的名单 */
  }
}

const markedDays = computed(() => posts.value.map((p) => new Date(p.createdAt).getDate()));

interface CheckinState {
  checkedToday: boolean;
  days: number;
  points: number;
  step: number;
  dates: string[];
}

const checkin = ref<CheckinState | null>(null);
const shopKey = ref(0);

async function loadCheckin() {
  if (!auth.user) {
    checkin.value = null;
    return;
  }
  try {
    checkin.value = await api.get<CheckinState>('/checkin');
  } catch {
    checkin.value = null;
  }
}

async function doCheckin() {
  try {
    const res = await api.post<CheckinState>('/checkin');
    checkin.value = res;
    shopKey.value += 1;
    notify.ok(`签到成功，+${res.step} 积分`);
  } catch (e: any) {
    notify.err(e?.message ?? '签到失败');
  }
}

watch(
  () => auth.user?.id,
  () => void loadCheckin()
);

onMounted(async () => {
  try {
    const [s, list, info] = await Promise.all([
      api.get<typeof stats.value>('/stats'),
      api.get<{ posts: PostItem[] }>('/posts?limit=4'),
      api.get<{ site: typeof site.value }>('/site'),
    ]);
    stats.value = s;
    posts.value = list.posts;
    site.value = info.site;
  } catch {
    /* 首屏失败时保持空状态 */
  } finally {
    loaded.value = true;
  }

  if (!auth.ready) await auth.fetchMe();
  void loadCheckin();
  void loadOnline();
  pollTimer = window.setInterval(loadOnline, 12000);
  offSocket = onSocket((msg) => {
    if (msg?.type === 'presence' || msg?.type === 'hello' || msg?.type === 'pong') {
      clearTimeout(debounce);
      debounce = window.setTimeout(loadOnline, 500);
    }
  });
});

onBeforeUnmount(() => {
  clearInterval(pollTimer);
  clearTimeout(debounce);
  offSocket?.();
});
</script>

<template>
  <div class="home">
    <header class="topbar">
      <span class="brandline">WELOG · WRITE ANYTHING, MEET ANYONE</span>
      <nav>
        <button
          class="theme-mini"
          :title="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'"
          @click="toggleTheme"
        >
          <Icon :name="theme === 'dark' ? 'moon' : 'sun'" :size="14" />
        </button>
        <router-link to="/posts">全部文章</router-link>
        <router-link v-if="auth.loggedIn" to="/dashboard" class="pill primary mini">进入工作台</router-link>
        <router-link v-else to="/login" class="pill primary mini">登录 / 注册</router-link>
      </nav>
    </header>

    <div class="stage">
      <!-- 左列 -->
      <div class="col">
        <NavCard :brand="true" title="General" :items="navItems">
          <template #foot>
            <router-link v-if="auth.loggedIn" to="/dashboard" class="pill primary mini">进入工作台</router-link>
            <template v-else>
              <router-link to="/login" class="pill primary mini">登录</router-link>
              <router-link to="/login?tab=register" class="pill ghost mini">注册</router-link>
            </template>
          </template>
        </NavCard>

        <section class="card pad latest">
          <div class="eyebrow">最新文章</div>
          <router-link v-for="p in posts.slice(0, 2)" :key="p.id" :to="`/p/${p.id}`" class="pitem">
            <span class="thumb" :class="'t' + (p.id % 3)"><i /></span>
            <span class="tx">
              <b>{{ p.title }}</b>
              <span>{{ fmtDate(p.createdAt) }} · {{ p.author.displayName }}</span>
            </span>
          </router-link>
          <div v-if="!posts.length" class="empty">{{ loaded ? '还没有文章，来写第一篇吧' : '加载中…' }}</div>
          <router-link to="/posts" class="more">
            查看全部 {{ stats.posts }} 篇 <Icon name="chevron" :size="10" />
          </router-link>
        </section>
      </div>

      <!-- 中列 -->
      <div class="col">
        <div class="card hero">
          <div class="logo">
            <SiteLogo :size="76" :radius="26" />
          </div>
          <h1>{{ site.name }}</h1>
          <p class="sub">{{ site.description }}</p>
          <div class="btns">
            <router-link :to="auth.loggedIn ? '/write' : '/login'" class="pill primary">开始写博客</router-link>
            <router-link to="/posts" class="pill ghost">逛逛社区</router-link>
          </div>
          <p class="meta">
            {{ stats.posts }} 篇文章 · {{ stats.users }} 位作者 · {{ stats.likes }} 次喜欢
          </p>
        </div>

        <div v-if="site.socials.length" class="socials">
          <a
            v-for="s in site.socials"
            :key="s.url"
            :href="s.url"
            target="_blank"
            rel="noopener noreferrer"
            class="pill"
          >
            <Icon :name="socialIconOf(s.type)" :size="15" /> {{ s.label || s.type }}
          </a>
        </div>

        <div class="card friends">
          <div class="f-head">
            <b>社区</b>
            <span class="chip mint">{{ onlineCount }} 人在线</span>
            <router-link to="/friends" class="all">好友 <Icon name="chevron" :size="10" /></router-link>
          </div>
          <OnlineBubbles :users="online" />
          <div class="msgbar">
            <Avatar name="welog" :size="28" />
            <span class="tx">
              <b>登录后可以加好友、发消息</b>
              <span>把同频的人留在同一个岛上</span>
            </span>
            <router-link :to="auth.loggedIn ? '/friends' : '/login'" class="go">
              <Icon name="arrow" :size="13" />
            </router-link>
          </div>
        </div>
      </div>

      <!-- 右列 -->
      <div class="col">
        <div class="write">
          <router-link :to="auth.loggedIn ? '/write' : '/login'" class="pill primary">
            <Icon name="edit" :size="14" /> 写博客
          </router-link>
        </div>

        <ClockCard :chip="stats.posts ? '持续更新中' : ''" />
        <CalendarCard
          class="cal-grow"
          :marked="markedDays"
          :checked-dates="checkin?.dates ?? []"
          :can-checkin="!!auth.user"
          :checked-today="!!checkin?.checkedToday"
          :step="checkin?.step ?? 10"
          @checkin="doCheckin"
        />

        <PointsShop :key="shopKey" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.topbar {
  max-width: 1440px;
  margin: 0 auto;
  padding: 22px 28px 0;
  display: flex;
  align-items: center;
  gap: 16px;
}

.brandline {
  font-size: 10px;
  letter-spacing: 2.4px;
  color: #9fb4c5;
}

.topbar nav {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 16px;
  font-size: 12px;
  color: #6d8398;
}

.theme-mini {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  color: #8ba0b3;
}

.theme-mini:hover {
  color: var(--accent-d);
  background: rgba(255, 255, 255, 0.55);
}

/* 左/中/右三列底部对齐：拉伸网格，让每列最后一张卡吃掉剩余高度 */
.home .stage {
  align-items: stretch;
}

.home .col {
  height: 100%;
}

.cal-grow {
  flex: 1;
}

/* 左侧最新文章 */
.latest {
  flex: 1;
  min-height: 208px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.latest .eyebrow {
  margin-bottom: 10px;
}

.pitem {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 0;
}

.thumb {
  position: relative;
  width: 40px;
  height: 40px;
  flex: none;
  border-radius: 13px;
  overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5);
}

.thumb i {
  position: absolute;
  width: 38px;
  height: 38px;
  right: -12px;
  top: -14px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.45);
}

.t0 { background: linear-gradient(140deg, #bfe1fa, #8cc4f0); }
.t1 { background: linear-gradient(140deg, #cbefe8, #8fdccb); }
.t2 { background: linear-gradient(140deg, #f6ddb6, #f2c58a); }

.tx {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.tx b {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-2);
  line-height: 1.4;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.tx span {
  font-size: 9.5px;
  color: var(--faint);
}

.more {
  margin-top: auto;
  padding-top: 12px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  color: #7fa2b9;
}

.empty {
  padding: 16px 0;
  font-size: 11px;
  color: var(--faint);
}

/* 主卡 */
.hero {
  padding: 26px 24px 22px;
  text-align: center;
}

.hero .logo {
  width: 76px;
  height: 76px;
  margin: 0 auto;
}

.hero h1 {
  margin-top: 16px;
  font-size: 31px;
  font-weight: 700;
  letter-spacing: -0.2px;
}

.hero .sub {
  margin-top: 9px;
  font-size: 13px;
  color: var(--muted);
}

.hero .btns {
  margin-top: 22px;
  display: flex;
  justify-content: center;
  gap: 10px;
}

.hero .btns .pill {
  padding: 0 20px;
}

.hero .meta {
  margin-top: 16px;
  font-size: 10.5px;
  color: var(--faint);
  letter-spacing: 0.3px;
}

.socials {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.socials .pill {
  height: 40px;
  padding: 0 16px;
  font-size: 12px;
  background: rgba(255, 255, 255, 0.55);
}

.socials .pill:hover {
  background: rgba(255, 255, 255, 0.85);
}

/* 社区卡 */
.friends {
  flex: 1;
  padding: 18px;
  display: flex;
  flex-direction: column;
}

.friends :deep(.orb-field) {
  flex: 1;
  height: auto;
  min-height: 168px;
}

.f-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
}

.f-head b {
  font-size: 13px;
  font-weight: 600;
}

.f-head .all {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10.5px;
  color: #8fb0c6;
}

.msgbar {
  margin-top: 16px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 10px;
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.8);
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: 0 8px 20px rgba(90, 140, 180, 0.1);
}

.msgbar .tx {
  flex: 1;
  min-width: 0;
}

.msgbar .tx b {
  display: block;
  font-size: 10.5px;
  font-weight: 600;
  color: #42607a;
}

.msgbar .tx span {
  display: block;
  margin-top: 1px;
  font-size: 10px;
  color: #93a9ba;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.msgbar .go {
  width: 28px;
  height: 28px;
  flex: none;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #5acbe9, #4c9fe4);
  box-shadow: 0 8px 16px rgba(76, 168, 214, 0.3);
}

/* 右列 */
.write {
  display: flex;
  align-items: center;
  gap: 14px;
}

@media (max-width: 1180px) {
  .topbar {
    padding: 16px 18px 0;
  }

  .like {
    padding-left: 0;
  }
}

/* 窄屏：顶部栏去掉长标语，导航不换行 */
@media (max-width: 560px) {
  .topbar {
    padding: 14px 16px 0;
    gap: 10px;
  }

  .brandline {
    display: none;
  }

  .topbar nav {
    gap: 12px;
    white-space: nowrap;
  }
}
</style>
