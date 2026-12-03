<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuth } from '../stores/auth';
import {
  api,
  fmtDate,
  fmtTime,
  fromNow,
  type Conversation,
  type Friend,
  type Message,
  type PostItem,
} from '../api';
import { connectSocket, onSocket, socketConnected } from '../socket';
import { notify } from '../toast';
import NavCard from '../components/NavCard.vue';
import Avatar from '../components/Avatar.vue';
import Icon from '../components/Icon.vue';
import PhotoWall from '../components/PhotoWall.vue';
import MusicCard from '../components/MusicCard.vue';

const auth = useAuth();
const router = useRouter();
const route = useRoute();

const myPosts = ref<PostItem[]>([]);
const convos = ref<Conversation[]>([]);
const friends = ref<Friend[]>([]);
const stats = ref({ posts: 0, users: 0, likes: 0, online: 0 });
type ChatPeer = Conversation['user'] & { online?: boolean };
const active = ref<ChatPeer | null>(null);
const messages = ref<Message[]>([]);
const chatText = ref('');
const msgBox = ref<HTMLElement | null>(null);
const draft = ref({ title: '', content: '' });
const publishing = ref(false);
const onlineSet = ref<Set<number>>(new Set());
const draftCount = ref(0);
const pendingFriends = ref(0);
const chatEl = ref<HTMLElement | null>(null);

/** 用服务端给的在线名单，把好友 / 会话 / 当前聊天对象的绿点刷新一遍 */
function applyOnlineSnapshot() {
  if (!onlineSet.value.size) return;
  friends.value.forEach((f) => (f.online = onlineSet.value.has(f.id)));
  convos.value.forEach((c) => (c.online = onlineSet.value.has(c.user.id)));
  if (active.value) active.value.online = onlineSet.value.has(active.value.id);
}

const navItems = computed(() => [
  { label: '概览', to: '/dashboard', icon: 'home' },
  { label: '草稿箱', to: '/drafts', icon: 'book', badge: draftCount.value || '' },
  { label: '好友', to: '/friends', icon: 'users', badge: unreadTotal.value + pendingFriends.value || '' },
  { label: '近期文章', to: '/my/posts', icon: 'doc' },
  { label: '写博客', to: '/write', icon: 'edit' },
  { label: '设置', to: '/settings', icon: 'sliders' },
]);

const unreadTotal = computed(() => convos.value.reduce((n, c) => n + c.unread, 0));
const onlineFriends = computed(() => friends.value.filter((f) => f.online));

const greeting = computed(() => {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 19) return '下午好';
  return '晚上好';
});

const myId = computed(() => auth.user?.id ?? 0);

async function loadMyPosts() {
  if (!auth.user) return;
  const { posts } = await api.get<{ posts: PostItem[] }>(
    `/posts?limit=6&author=${encodeURIComponent(auth.user.username)}`
  );
  myPosts.value = posts;
}

async function loadConvos() {
  const { conversations } = await api.get<{ conversations: Conversation[] }>('/conversations');
  convos.value = conversations;
}

async function loadFriends() {
  const { friends: list } = await api.get<{ friends: Friend[] }>('/friends');
  friends.value = list;
}

async function loadStats() {
  stats.value = await api.get<typeof stats.value>('/stats');
}

async function loadDraftCount() {
  const { posts } = await api.get<{ posts: PostItem[] }>('/posts/mine?status=draft');
  draftCount.value = posts.length;
}

async function openChat(user: ChatPeer, reveal = false) {
  active.value = { ...user, online: onlineSet.value.size ? onlineSet.value.has(user.id) : user.online };
  try {
    const { messages: list } = await api.get<{ messages: Message[] }>(`/messages/${user.id}`);
    messages.value = list;
    const c = convos.value.find((c) => c.user.id === user.id);
    if (c) c.unread = 0;
    await scrollBottom();
  } catch {
    messages.value = [];
  }
  if (reveal) {
    await nextTick();
    chatEl.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

async function scrollBottom() {
  await nextTick();
  if (msgBox.value) msgBox.value.scrollTop = msgBox.value.scrollHeight;
}

function pushMessage(m: Message) {
  if (messages.value.some((x) => x.id === m.id)) return;
  messages.value.push(m);
  void scrollBottom();
}

async function send() {
  const text = chatText.value.trim();
  if (!text || !active.value) return;
  chatText.value = '';
  try {
    const { message } = await api.post<{ message: Message }>('/messages', {
      to: active.value.id,
      content: text,
    });
    pushMessage(message);
    void loadConvos();
  } catch (e: any) {
    chatText.value = text;
    notify.err(e?.message ?? '发送失败');
  }
}

async function publish() {
  if (!draft.value.title.trim() || publishing.value) return;
  publishing.value = true;
  try {
    const { id } = await api.post<{ id: number }>('/posts', {
      title: draft.value.title.trim(),
      content: draft.value.content,
    });
    draft.value = { title: '', content: '' };
    await Promise.all([loadMyPosts(), loadStats()]);
    notify.ok('已发布');
    if (id) router.push(`/p/${id}`);
  } catch (e: any) {
    notify.err(e?.message ?? '发布失败');
  } finally {
    publishing.value = false;
  }
}

async function logout() {
  await auth.logout();
  router.replace('/');
}

let off: (() => void) | null = null;

onMounted(async () => {
  if (!auth.ready) await auth.fetchMe();
  if (!auth.user) return;

  connectSocket();
  off = onSocket((msg) => {
    if (msg?.type === 'hello' || msg?.type === 'pong') {
      // 服务端在连接建立时、以及每次心跳回复时都会带一份在线名单快照
      onlineSet.value = new Set<number>(msg.onlineIds ?? []);
      applyOnlineSnapshot();
      return;
    }
    if (msg?.type === 'message' && msg.message) {
      const m = msg.message as Message;
      const isActive =
        active.value && (m.fromUserId === active.value.id || m.toUserId === active.value.id);
      if (isActive) pushMessage(m);
      void loadConvos();
    }
    if (msg?.type === 'friend_request') {
      pendingFriends.value += 1;
    }
    if (msg?.type === 'friend_accepted') {
      void loadFriends();
    }
    if (msg?.type === 'presence') {
      const uid = Number(msg.userId);
      if (msg.online) onlineSet.value.add(uid);
      else onlineSet.value.delete(uid);
      const f = friends.value.find((x) => x.id === uid);
      if (f) f.online = !!msg.online;
      const c = convos.value.find((x) => x.user.id === uid);
      if (c) c.online = !!msg.online;
      if (active.value?.id === uid) active.value.online = !!msg.online;
    }
  });

  await Promise.all([loadMyPosts(), loadConvos(), loadFriends(), loadStats(), loadDraftCount()]);
  try {
    const { requests } = await api.get<{ requests: unknown[] }>('/friends/requests');
    pendingFriends.value = requests.length;
  } catch {
    /* 拿不到请求数不影响工作台 */
  }
  applyOnlineSnapshot();

  // 从好友页点「发消息」跳过来时，直接打开对应会话
  const chatId = Number(route.query.chat);
  if (chatId) {
    const friend = friends.value.find((x) => x.id === chatId);
    if (friend) {
      await openChat(friend, true);
      return;
    }
  }

  // 默认打开第一个会话
  if (convos.value.length && !active.value) void openChat(convos.value[0].user);
});

onBeforeUnmount(() => off?.());
</script>

<template>
  <div class="dash">
    <div class="stage">
      <!-- 左列 -->
      <div class="col">
        <NavCard :user="auth.user" title="Workspace" :items="navItems">
          <template #foot>
            <router-link to="/" class="pill ghost mini">回首页</router-link>
            <button class="pill ghost mini" @click="logout">退出</button>
          </template>
        </NavCard>

        <section class="card pad myposts">
          <div class="eyebrow">我的文章</div>
          <router-link v-for="p in myPosts.slice(0, 4)" :key="p.id" :to="`/p/${p.id}`" class="mrow">
            <span class="tx">
              <b>{{ p.title }}</b>
              <span>{{ fmtDate(p.createdAt) }} · {{ p.likes }} 喜欢</span>
            </span>
          </router-link>
          <div v-if="!myPosts.length" class="empty">还没有文章</div>
          <router-link to="/write" class="more">写一篇新的 <Icon name="chevron" :size="10" /></router-link>
        </section>

        <MusicCard class="bgm" />
      </div>

      <!-- 中列 -->
      <div class="col">
        <section class="card composer">
          <div class="top">
            <Avatar
              :name="auth.user?.displayName || auth.user?.username || '?'"
              :src="auth.user?.avatar"
              :size="44"
            />
            <span class="hi">
              <b>{{ greeting }}，{{ auth.user?.displayName }}</b>
              <span>今天想写点什么？</span>
            </span>
          </div>

          <input v-model="draft.title" class="field title" placeholder="给这篇文章起个标题…" />
          <textarea
            v-model="draft.content"
            class="area"
            rows="3"
            placeholder="写点什么，支持 Markdown…"
          />

          <div class="actions">
            <router-link to="/write" class="tiny link"><Icon name="edit" :size="12" /> 打开完整编辑器</router-link>
            <button class="pill primary" :disabled="publishing || !draft.title.trim()" @click="publish">
              {{ publishing ? '发布中…' : '发布' }}
            </button>
          </div>
        </section>

        <div class="stats">
          <div class="pill"><b>{{ myPosts.length }}</b><span>我的文章</span></div>
          <div class="pill"><b>{{ onlineFriends.length }}</b><span>好友在线</span></div>
          <div class="pill"><b>{{ unreadTotal }}</b><span>未读消息</span></div>
        </div>

        <section class="card convos">
          <div class="c-head">
            <b>最近消息</b>
            <span v-if="unreadTotal" class="chip">{{ unreadTotal }} 条未读</span>
            <router-link to="/friends" class="all">好友 <Icon name="chevron" :size="10" /></router-link>
          </div>

          <button
            v-for="c in convos"
            :key="c.user.id"
            class="convo"
            :class="{ on: active?.id === c.user.id }"
            @click="openChat(c.user, true)"
          >
            <Avatar :name="c.user.displayName" :src="c.user.avatar" :size="32" :online="c.online" />
            <span class="who">
              <span class="l1"><b>{{ c.user.displayName }}</b></span>
              <span class="last">{{ c.lastText }}</span>
            </span>
            <span class="meta">
              <span class="time">{{ fromNow(c.at) }}</span>
              <span v-if="c.unread" class="unread">{{ c.unread }}</span>
            </span>
          </button>

          <div v-if="!convos.length" class="empty">
            还没有聊天记录，去<router-link to="/friends" class="link">加个好友</router-link>吧
          </div>
        </section>

        <section ref="chatEl" class="card chatdock">
          <template v-if="active">
            <div class="cb-head">
              <Avatar :name="active.displayName" :src="active.avatar" :size="32" :online="active.online" />
              <span class="who">
                <b>{{ active.displayName }}</b>
                <i :class="{ off: !active.online, link: !socketConnected }">
                  {{ !socketConnected ? '连接中…' : active.online ? '在线' : '离线' }}
                </i>
              </span>
              <button class="close" @click="active = null"><Icon name="x" :size="13" /></button>
            </div>

            <div ref="msgBox" class="cb-body">
              <div v-for="m in messages" :key="m.id" class="bubble" :class="m.fromUserId === myId ? 'out' : 'in'">
                {{ m.content }}
                <time>{{ fmtTime(m.at) }}</time>
              </div>
              <p v-if="!messages.length" class="tiny empty">打个招呼吧</p>
            </div>

            <div class="cb-input">
              <input
                v-model="chatText"
                class="field"
                placeholder="输入消息，回车发送…"
                @keydown.enter.prevent="send"
              />
              <button class="send" :disabled="!chatText.trim()" @click="send">
                <Icon name="send" :size="14" />
              </button>
            </div>
          </template>

          <template v-else>
            <div class="cb-empty">
              <Avatar name="welog" :size="44" />
              <b>还没有打开会话</b>
              <span>在「最近消息」里选一位好友开始聊天</span>
            </div>
          </template>
        </section>
      </div>

      <!-- 右列：照片墙 -->
      <div class="col">
        <PhotoWall class="wallcard" />
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 工作台的栅格比通用栅格宽一点：右栏要放得下照片墙 */
.dash .stage {
  grid-template-columns: 292px 420px 400px;
  /* 三列拉齐高度，底部就不会参差不齐 */
  align-items: stretch;
}

.wallcard {
  flex: 1;
  min-height: 560px;
}

.bgm {
  margin-top: auto;
}

.chatdock {
  flex: 1;
}

@media (max-width: 1180px) {
  /* .dash .stage 比基础 .stage 优先级高，必须在这里单独覆盖成单列 */
  .dash .stage {
    grid-template-columns: minmax(0, 460px);
    padding: 40px 18px 64px;
    gap: 20px;
  }

  .wallcard {
    flex: none;
    min-height: 460px;
  }
}

@media (max-width: 560px) {
  .dash .stage {
    padding: 24px 14px 48px;
  }

  .wallcard {
    min-height: 400px;
  }
}

.myposts {
  min-height: 208px;
  display: flex;
  flex-direction: column;
}

.myposts .eyebrow {
  margin-bottom: 10px;
}

.mrow {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 0;
}

.mrow .tx {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.mrow b {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mrow span {
  font-size: 9.5px;
  color: var(--faint);
}

.more {
  margin-top: auto;
  padding-top: 10px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  color: #7fa2b9;
}

.empty {
  padding: 14px 0;
  font-size: 11px;
  color: var(--faint);
}

/* 写作卡 */
.composer {
  padding: 22px;
}

.top {
  display: flex;
  align-items: center;
  gap: 11px;
  margin-bottom: 16px;
}

.hi {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.hi b {
  font-size: 16px;
  font-weight: 600;
}

.hi span {
  font-size: 10.5px;
  color: var(--faint);
}

.title {
  height: 46px;
  font-size: 14px;
  font-weight: 600;
  margin-bottom: 10px;
}

.area {
  width: 100%;
  padding: 12px 14px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.9);
  background: rgba(255, 255, 255, 0.72);
  font-size: 12.5px;
  line-height: 1.8;
  color: var(--ink);
  resize: vertical;
  outline: none;
}

.area:focus {
  border-color: #9ed8ee;
  box-shadow: 0 0 0 3px rgba(94, 196, 226, 0.18);
}

.actions {
  margin-top: 12px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.actions .link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: #7fa2b9;
}

.actions > .pill:last-child {
  margin-left: auto;
}

.notice {
  margin-left: auto;
  font-size: 11px;
  color: #4cae94;
}

/* 数据胶囊 */
.stats {
  display: flex;
  gap: 12px;
}

.stats .pill {
  flex: 1;
  height: 44px;
  gap: 6px;
  background: rgba(255, 255, 255, 0.52);
}

.stats b {
  font-family: 'Segoe UI', sans-serif;
  font-size: 13px;
  color: #3f6076;
}

.stats span {
  font-size: 10px;
  color: #8ca4b6;
}

/* 会话列表 */
.convos {
  padding: 18px;
}

.c-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.c-head b {
  font-size: 13px;
  font-weight: 600;
}

.c-head .all {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 10.5px;
  color: #8fb0c6;
}

.convo {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 6px;
  border-radius: 12px;
  text-align: left;
}

.convo:hover {
  background: rgba(255, 255, 255, 0.55);
}

.convo.on {
  background: rgba(255, 255, 255, 0.8);
}

.convo .who {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.convo .who b {
  font-size: 11.5px;
  font-weight: 600;
}

.convo .last {
  font-size: 10px;
  color: #94aaba;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.convo .meta {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 5px;
}

.convo .time {
  font-size: 9.5px;
  color: #afc2d0;
}

.convo .unread {
  min-width: 17px;
  height: 17px;
  padding: 0 5px;
  border-radius: 999px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #5acbe9, #4c9fe4);
  color: #fff;
  font-size: 9.5px;
  font-weight: 700;
}

/* 聊天窗 */
.chatdock {
  padding: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-height: 300px;
}

.cb-head {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 12px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.7);
}

.cb-head .who {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.cb-head b {
  font-size: 12.5px;
  font-weight: 600;
}

.cb-head i {
  font-style: normal;
  font-size: 9.5px;
  color: #4cb79b;
}

.cb-head i.off {
  color: #a9bac8;
}

.cb-head i.link {
  color: #d5a052;
}

.cb-head .close {
  margin-left: auto;
  color: #a3b7c6;
  display: flex;
}

.cb-body {
  flex: 1;
  height: 200px;
  max-height: 260px;
  overflow-y: auto;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.bubble {
  max-width: 84%;
  padding: 8px 11px;
  border-radius: 14px;
  font-size: 11.5px;
  line-height: 1.65;
  word-break: break-word;
}

.bubble time {
  display: block;
  margin-top: 3px;
  font-size: 9px;
  opacity: 0.55;
}

.bubble.in {
  align-self: flex-start;
  background: rgba(255, 255, 255, 0.85);
  color: #3d5165;
  border-bottom-left-radius: 5px;
}

.bubble.out {
  align-self: flex-end;
  background: linear-gradient(135deg, #4c9fe4, #5acbe9);
  color: #fff;
  border-bottom-right-radius: 5px;
  box-shadow: 0 6px 14px rgba(76, 168, 214, 0.24);
}

.cb-input {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid rgba(255, 255, 255, 0.7);
}

.cb-input .field {
  height: 34px;
  border-radius: 10px;
  font-size: 11.5px;
}

.send {
  width: 32px;
  height: 32px;
  flex: none;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: linear-gradient(135deg, #65d3ed, #4c9fe4);
  box-shadow: 0 8px 18px rgba(76, 168, 214, 0.3);
}

.send:disabled {
  opacity: 0.5;
}

.cb-empty {
  flex: 1;
  min-height: 220px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px;
  text-align: center;
}

.cb-empty b {
  font-size: 12.5px;
}

.cb-empty span {
  font-size: 10.5px;
  color: var(--faint);
}

.write {
  display: flex;
  align-items: center;
  gap: 14px;
}

.link {
  color: var(--accent-d);
}

.link:hover {
  text-decoration: underline;
}
</style>
