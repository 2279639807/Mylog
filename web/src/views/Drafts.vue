<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api, fromNow, type PostItem } from '../api';
import { notify } from '../toast';
import Icon from '../components/Icon.vue';

const tab = ref<'draft' | 'published'>('draft');
const drafts = ref<PostItem[]>([]);
const published = ref<PostItem[]>([]);
const loading = ref(false);

const list = computed(() => (tab.value === 'draft' ? drafts.value : published.value));

async function load() {
  loading.value = true;
  try {
    const [d, p] = await Promise.all([
      api.get<{ posts: PostItem[] }>('/posts/mine?status=draft'),
      api.get<{ posts: PostItem[] }>('/posts/mine?status=published'),
    ]);
    drafts.value = d.posts;
    published.value = p.posts;
  } finally {
    loading.value = false;
  }
}

async function publish(post: PostItem) {
  try {
    await api.put(`/posts/${post.id}`, { status: 'published' });
    await load();
    notify.ok(`《${post.title}》已发布`);
  } catch (e: any) {
    notify.err(e?.message ?? '发布失败');
  }
}

async function remove(post: PostItem) {
  if (!confirm(`删除《${post.title}》？删除后无法恢复。`)) return;
  try {
    await api.del(`/posts/${post.id}`);
    await load();
    notify.ok(`《${post.title}》已删除`);
  } catch (e: any) {
    notify.err(e?.message ?? '删除失败');
  }
}

onMounted(load);
</script>

<template>
  <div class="page">
    <header class="head">
      <router-link to="/dashboard" class="back">← 工作台</router-link>
      <div>
        <h1>草稿箱</h1>
        <p>{{ drafts.length }} 篇草稿 · {{ published.length }} 篇已发布</p>
      </div>
      <router-link to="/write" class="pill primary mini">写新文章</router-link>
    </header>

    <div class="tabs">
      <button :class="{ on: tab === 'draft' }" @click="tab = 'draft'">
        草稿 <span class="n">{{ drafts.length }}</span>
      </button>
      <button :class="{ on: tab === 'published' }" @click="tab = 'published'">
        已发布 <span class="n">{{ published.length }}</span>
      </button>
    </div>

    <div class="list">
      <article v-for="p in list" :key="p.id" class="card row">
        <div class="main">
          <router-link :to="`/p/${p.id}`" class="title">{{ p.title }}</router-link>
          <p class="excerpt">{{ p.excerpt || '（还没有内容）' }}</p>
          <div class="meta">
            <span>{{ p.category }}</span>
            <span>·</span>
            <span>更新于 {{ fromNow(p.updatedAt) }}</span>
            <span v-if="p.hidden" class="chip warm">隐藏</span>
          </div>
        </div>
        <div class="ops">
          <router-link :to="`/write/${p.id}`" class="pill ghost mini">
            <Icon name="edit" :size="11" /> 编辑
          </router-link>
          <button v-if="p.status === 'draft'" class="pill primary mini" @click="publish(p)">
            发布
          </button>
          <button class="pill ghost mini danger" @click="remove(p)">删除</button>
        </div>
      </article>

      <p v-if="!loading && !list.length" class="empty">
        {{ tab === 'draft' ? '没有草稿，写一篇试试' : '还没有发布过文章' }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.page {
  max-width: 820px;
  margin: 0 auto;
  padding: 44px 20px 80px;
}

.head {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  margin-bottom: 18px;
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

.head .pill {
  margin-left: auto;
}

.notice {
  margin-bottom: 10px;
  font-size: 12px;
  color: #4cae94;
}

.notice.err {
  color: #d9536a;
}

.tabs {
  display: flex;
  gap: 6px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.55);
  width: fit-content;
  margin-bottom: 14px;
}

.tabs button {
  height: 32px;
  padding: 0 16px;
  border-radius: 10px;
  font-size: 12px;
  color: #6b8094;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.tabs button.on {
  background: #fff;
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 6px 14px rgba(90, 130, 170, 0.12);
}

.tabs .n {
  font-size: 10px;
  color: #8fa6b8;
}

.list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.row {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 16px 18px;
}

.main {
  flex: 1;
  min-width: 0;
}

.title {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--ink);
}

.title:hover {
  color: var(--accent-d);
}

.excerpt {
  margin-top: 5px;
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--muted);
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.meta {
  margin-top: 7px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: var(--faint);
}

.ops {
  display: flex;
  gap: 8px;
  flex: none;
}

.danger:hover {
  color: #c94f66;
  border-color: rgba(201, 79, 102, 0.3);
}

.empty {
  padding: 40px 0;
  text-align: center;
  font-size: 12px;
  color: var(--faint);
}

@media (max-width: 640px) {
  .row {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
