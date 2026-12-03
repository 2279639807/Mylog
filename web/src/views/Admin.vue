<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, fmtDate, ApiError } from '../api';
import { notify } from '../toast';
import Avatar from '../components/Avatar.vue';

interface AdminUser {
  id: number;
  username: string;
  displayName: string;
  avatar?: string | null;
  createdAt: string;
  posts: number;
  friends: number;
  email?: string | null;
  isOwner: boolean;
}

const users = ref<AdminUser[]>([]);
const loading = ref(true);
const error = ref('');
const removing = ref(0);

async function load() {
  loading.value = true;
  error.value = '';
  try {
    const res = await api.get<{ users: AdminUser[] }>('/admin/users');
    users.value = res.users;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : '加载失败';
  } finally {
    loading.value = false;
  }
}

async function remove(u: AdminUser) {
  if (u.isOwner) return;
  if (
    !confirm(
      `确定注销「${u.displayName}」吗？\n\nTA 的文章、好友关系、聊天记录、照片、歌曲都会被永久删除，无法恢复。`
    )
  ) {
    return;
  }
  removing.value = u.id;
  try {
    await api.del(`/admin/users/${u.id}`);
    notify.ok(`已注销 ${u.displayName}`);
    users.value = users.value.filter((x) => x.id !== u.id);
  } catch (e: any) {
    notify.err(e?.message ?? '操作失败');
  } finally {
    removing.value = 0;
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="page">
    <header class="head">
      <router-link to="/settings" class="back">← 设置</router-link>
      <div>
        <h1>用户管理</h1>
        <p>共 {{ users.length }} 个注册用户，注销会连带删除对方的内容。</p>
      </div>
    </header>

    <p v-if="loading" class="state">加载中…</p>
    <p v-else-if="error" class="state err">{{ error }}</p>

    <div v-else class="card list">
      <div v-for="u in users" :key="u.id" class="row">
        <Avatar :name="u.displayName" :src="u.avatar" :size="38" />
        <div class="who">
          <b>{{ u.displayName }}</b>
          <span>
            #{{ u.id }} · {{ u.username }}
            <template v-if="u.email"> · {{ u.email }}</template>
          </span>
        </div>
        <div class="meta">
          <span>{{ u.posts }} 篇</span>
          <span>{{ u.friends }} 好友</span>
          <span>{{ fmtDate(u.createdAt) }} 注册</span>
        </div>
        <span v-if="u.isOwner" class="tag">站长</span>
        <button
          v-else
          class="pill ghost mini danger"
          :disabled="removing === u.id"
          @click="remove(u)"
        >
          {{ removing === u.id ? '处理中…' : '注销' }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.page {
  max-width: 780px;
  margin: 0 auto;
  padding: 44px 20px 80px;
}

.head {
  display: flex;
  align-items: flex-start;
  gap: 18px;
  margin-bottom: 18px;
}

.head h1 {
  font-size: 24px;
  letter-spacing: -0.4px;
}

.head p {
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted);
}

.back {
  font-size: 12px;
  color: #6d8398;
  padding-top: 8px;
}

.state {
  padding: 30px 0;
  text-align: center;
  font-size: 12.5px;
  color: var(--faint);
}

.state.err {
  color: #d9536a;
}

.list {
  padding: 8px 18px;
}

.row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.75);
}

.row:last-child {
  border-bottom: 0;
}

.who {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.who b {
  font-size: 13px;
  font-weight: 600;
}

.who span {
  font-size: 10.5px;
  color: var(--faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta {
  margin-left: auto;
  display: flex;
  gap: 10px;
  font-size: 10.5px;
  color: var(--faint);
  white-space: nowrap;
}

.tag {
  flex: none;
  padding: 3px 9px;
  border-radius: 99px;
  font-size: 10px;
  color: #3d8fb0;
  background: rgba(79, 195, 227, 0.14);
}

.row .pill {
  flex: none;
}

.row .danger {
  color: #c94f66;
}

@media (max-width: 640px) {
  .meta {
    display: none;
  }
}
</style>
