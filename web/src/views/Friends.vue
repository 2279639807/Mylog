<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { api, type Friend, type User } from '../api';
import { socialIcon, type SocialLink } from '../socials';
import { notify } from '../toast';
import { onSocket } from '../socket';
import Avatar from '../components/Avatar.vue';
import Icon from '../components/Icon.vue';

interface RequestRow extends User {
  requestId: number;
  createdAt: string;
}

interface Profile {
  id: number;
  username: string;
  displayName: string;
  bio: string;
  avatar?: string | null;
  socials: SocialLink[];
  online: boolean;
  posts: number;
  likes: number;
  friends: number;
  isFriend: boolean;
  avatarRing?: boolean;
  title?: string | null;
  createdAt: string;
}

const friends = ref<Friend[]>([]);
const requests = ref<RequestRow[]>([]);
const q = ref('');
const results = ref<(User & { isFriend?: boolean; online?: boolean })[]>([]);
const searching = ref(false);

const card = ref<Profile | null>(null);
const cardLoading = ref(false);

async function openCard(u: { id: number }) {
  cardLoading.value = true;
  try {
    const { user } = await api.get<{ user: Profile }>(`/users/${u.id}`);
    card.value = user;
  } catch (e: any) {
    notify.err(e?.message ?? '名片加载失败');
  } finally {
    cardLoading.value = false;
  }
}

function closeCard() {
  card.value = null;
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') closeCard();
}

async function load() {
  const [f, r] = await Promise.all([
    api.get<{ friends: Friend[] }>('/friends'),
    api.get<{ requests: RequestRow[] }>('/friends/requests'),
  ]);
  friends.value = f.friends;
  requests.value = r.requests;
}

let timer = 0;
watch(q, () => {
  clearTimeout(timer);
  const text = q.value.trim();
  if (!text) {
    results.value = [];
    return;
  }
  timer = window.setTimeout(async () => {
    searching.value = true;
    try {
      const res = await api.get<{ users: (User & { isFriend?: boolean; online?: boolean })[] }>(
        `/users/search?q=${encodeURIComponent(text)}`
      );
      results.value = res.users;
    } finally {
      searching.value = false;
    }
  }, 280);
});

async function add(u: User) {
  try {
    const res = await api.post<{ ok: boolean; accepted?: boolean }>('/friends/request', { userId: u.id });
    notify.ok(res.accepted ? '你们已经是好友了' : '好友申请已发送');
    u.isFriend = true;
    await load();
  } catch (e: any) {
    notify.err(e?.message ?? '发送失败');
  }
}

async function accept(r: RequestRow) {
  await api.post('/friends/accept', { requestId: r.requestId });
  notify.ok('已接受好友申请');
  await load();
}

async function ignore(r: RequestRow) {
  await api.del(`/friends/${r.requestId}`);
  await load();
}

const offSocket = onSocket((msg) => {
  // 收到好友申请 / 对方接受时，刷新列表（申请列表和好友列表一起变）
  if (msg?.type === 'friend_request' || msg?.type === 'friend_accepted') void load();
});

onMounted(() => {
  void load();
  window.addEventListener('keydown', onKey);
});

onBeforeUnmount(() => {
  offSocket();
  window.removeEventListener('keydown', onKey);
});
</script>

<template>
  <div class="page">
    <header class="head">
      <router-link to="/dashboard" class="back">← 工作台</router-link>
      <div>
        <h1>好友</h1>
        <p>{{ friends.length }} 位好友 · {{ friends.filter((f) => f.online).length }} 人在线</p>
      </div>
    </header>

    <section class="card pad">
      <div class="eyebrow">找人</div>
      <div class="search">
        <Icon name="search" :size="14" />
        <input v-model="q" placeholder="搜用户名或昵称…" />
        <span v-if="searching" class="tiny">搜索中…</span>
      </div>

      <div v-if="results.length" class="results">
        <div v-for="u in results" :key="u.id" class="row">
          <button class="av-btn" title="查看名片" @click="openCard(u)">
            <Avatar :name="u.displayName" :src="u.avatar" :size="32" :online="u.online ?? null" />
          </button>
          <span class="who">
            <b>{{ u.displayName }}</b>
            <span>@{{ u.username }}</span>
          </span>
          <button v-if="!u.isFriend" class="pill primary mini" @click="add(u)">加好友</button>
          <span v-else class="chip">已是好友</span>
        </div>
      </div>
      <p v-else-if="q.trim() && !searching" class="tiny empty">没有找到这个人</p>
    </section>

    <section v-if="requests.length" class="card pad">
      <div class="eyebrow">好友申请</div>
      <div v-for="r in requests" :key="r.requestId" class="row">
        <Avatar :name="r.displayName" :src="r.avatar" :size="34" />
        <span class="who">
          <b>{{ r.displayName }}</b>
          <span>@{{ r.username }} 想加你为好友</span>
        </span>
        <button class="pill primary mini" @click="accept(r)">接受</button>
        <button class="pill ghost mini" @click="ignore(r)">忽略</button>
      </div>
    </section>

    <section class="card pad">
      <div class="eyebrow">我的好友</div>
      <div v-for="f in friends" :key="f.id" class="row">
        <button class="av-btn" title="查看名片" @click="openCard(f)">
          <Avatar :name="f.displayName" :src="f.avatar" :size="34" :online="f.online" />
        </button>
        <span class="who">
          <b>{{ f.displayName }}</b>
          <span>@{{ f.username }}</span>
        </span>
        <button class="pill ghost mini" @click="openCard(f)">名片</button>
        <router-link :to="`/dashboard?chat=${f.id}`" class="pill primary mini">发消息</router-link>
      </div>
      <p v-if="!friends.length" class="tiny empty">还没有好友，搜一个吧</p>
    </section>

    <Teleport to="body">
      <Transition name="fade">
        <div v-if="card" class="card-mask" @click.self="closeCard">
          <div class="profile-card">
            <button class="p-close" title="关闭" @click="closeCard">
              <Icon name="x" :size="14" />
            </button>

            <div class="p-top">
              <Avatar
                :name="card.displayName"
                :src="card.avatar"
                :size="64"
                :online="card.online"
                :ring="card.avatarRing"
              />
              <div class="p-id">
                <b>{{ card.displayName }}</b>
                <span v-if="card.title" class="p-title">{{ card.title }}</span>
                <span>@{{ card.username }}</span>
                <em :class="{ on: card.online }">{{ card.online ? '在线' : '离线' }}</em>
              </div>
            </div>

            <p class="p-bio">{{ card.bio || '这个人还没有写简介' }}</p>

            <div class="p-stats">
              <div><b>{{ card.posts }}</b><span>文章</span></div>
              <div><b>{{ card.likes }}</b><span>获赞</span></div>
              <div><b>{{ card.friends }}</b><span>好友</span></div>
            </div>

            <div v-if="card.socials.length" class="p-socials">
              <a
                v-for="s in card.socials"
                :key="s.url"
                :href="s.url"
                target="_blank"
                rel="noopener noreferrer"
                class="p-soc"
              >
                <Icon :name="socialIcon(s.type)" :size="13" /> {{ s.label || s.type }}
              </a>
            </div>

            <p class="p-since">加入于 {{ card.createdAt.slice(0, 10) }}</p>

            <div class="p-actions">
              <router-link :to="`/dashboard?chat=${card.id}`" class="pill primary">发消息</router-link>
              <button class="pill ghost" @click="closeCard">关闭</button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.page {
  max-width: 720px;
  margin: 0 auto;
  padding: 44px 20px 80px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.head {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  margin-bottom: 4px;
}

.head h1 {
  font-size: 24px;
  letter-spacing: -0.4px;
}

.head p {
  margin-top: 5px;
  font-size: 11.5px;
  color: var(--muted);
}

.back {
  font-size: 12px;
  color: #6d8398;
  align-self: flex-start;
  padding-top: 4px;
}

.notice {
  font-size: 12px;
  color: #4cae94;
}

.eyebrow {
  margin-bottom: 12px;
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 12px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.95);
  color: #8fa2b8;
}

.search input {
  flex: 1;
  border: 0;
  background: transparent;
  font-size: 12.5px;
  outline: none;
}

.results {
  margin-top: 10px;
}

.row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
}

.who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.who b {
  font-size: 12px;
  font-weight: 600;
}

.who span {
  font-size: 10px;
  color: var(--faint);
}

.empty {
  padding: 12px 0;
}

/* 头像可点，打开名片 */
.av-btn {
  display: flex;
  padding: 0;
  border-radius: 50%;
  transition: transform 0.15s ease;
}

.av-btn:hover {
  transform: translateY(-1px) scale(1.04);
}

/* 好友名片 */
.card-mask {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(226, 238, 248, 0.58);
  -webkit-backdrop-filter: blur(16px) saturate(120%);
  backdrop-filter: blur(16px) saturate(120%);
}

.profile-card {
  position: relative;
  width: min(362px, 100%);
  padding: 28px 26px 22px;
  border-radius: 26px;
  background: rgba(255, 255, 255, 0.93);
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: 0 34px 80px rgba(50, 85, 115, 0.24);
  animation: pop 0.18s ease;
  text-align: center;
}

@keyframes pop {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.97);
  }
}

.p-close {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #8fa3b4;
  background: rgba(255, 255, 255, 0.7);
}

.p-close:hover {
  color: #d9536a;
  background: #fff;
}

.p-top {
  display: flex;
  align-items: center;
  gap: 14px;
  text-align: left;
  padding-right: 30px;
}

.p-id {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.p-id b {
  font-size: 17px;
  font-weight: 700;
  letter-spacing: -0.2px;
}

.p-id span {
  font-size: 11px;
  color: var(--faint);
}

.p-title {
  align-self: flex-start;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 9.5px;
  color: #b07a2a;
  background: rgba(242, 180, 92, 0.22);
}

.p-id em {
  align-self: flex-start;
  margin-top: 2px;
  padding: 1px 8px;
  border-radius: 999px;
  font-style: normal;
  font-size: 9.5px;
  color: #8fa3b4;
  background: rgba(140, 170, 195, 0.16);
}

.p-id em.on {
  color: #3f9d84;
  background: rgba(111, 214, 193, 0.2);
}

.p-bio {
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
  font-size: 11.5px;
  line-height: 1.8;
  color: var(--muted);
  text-align: left;
}

.p-stats {
  margin-top: 14px;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}

.p-stats div {
  padding: 9px 6px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.6);
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.p-stats b {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink-2);
}

.p-stats span {
  font-size: 9.5px;
  color: #97aabb;
}

.p-socials {
  margin-top: 14px;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}

.p-soc {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 999px;
  font-size: 10.5px;
  color: #5b768c;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.95);
}

.p-soc:hover {
  color: var(--accent-d);
  background: #fff;
}

.p-since {
  margin-top: 12px;
  font-size: 9.5px;
  color: #b0c2d0;
}

.p-actions {
  margin-top: 16px;
  display: flex;
  justify-content: center;
  gap: 10px;
}

.p-actions .pill {
  height: 38px;
  padding: 0 20px;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.16s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
