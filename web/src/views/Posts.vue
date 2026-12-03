<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { api, type PostItem } from '../api';
import PostCard from '../components/PostCard.vue';
import Icon from '../components/Icon.vue';

const posts = ref<PostItem[]>([]);
const total = ref(0);
const loading = ref(false);

const q = ref('');
const tag = ref('');
const tags = ref<{ tag: string; n: number }[]>([]);

function params(offset: number): string {
  const p = new URLSearchParams({ limit: '12', offset: String(offset) });
  if (q.value.trim()) p.set('q', q.value.trim());
  if (tag.value) p.set('tag', tag.value);
  return p.toString();
}

async function load(more = false) {
  if (loading.value) return;
  loading.value = true;
  try {
    const offset = more ? posts.value.length : 0;
    const res = await api.get<{ posts: PostItem[]; total: number }>(`/posts?${params(offset)}`);
    posts.value = more ? [...posts.value, ...res.posts] : res.posts;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

async function loadTags() {
  try {
    const res = await api.get<{ tags: { tag: string; n: number }[] }>('/posts/tags');
    tags.value = res.tags;
  } catch {
    /* 标签拿不到不影响列表 */
  }
}

let timer = 0;
watch(q, () => {
  clearTimeout(timer);
  timer = window.setTimeout(() => void load(), 300);
});

function pickTag(t: string) {
  tag.value = tag.value === t ? '' : t;
  void load();
}

onMounted(() => {
  void loadTags();
  void load();
});
</script>

<template>
  <div class="page">
    <header class="head">
      <router-link to="/" class="back">← 首页</router-link>
      <div>
        <h1>全部文章</h1>
        <p>共 {{ total }} 篇{{ q.trim() || tag ? '（筛选结果）' : '，慢慢看。' }}</p>
      </div>
      <router-link to="/write" class="pill primary">写一篇</router-link>
    </header>

    <div class="tools">
      <label class="search">
        <Icon name="search" :size="14" />
        <input v-model="q" placeholder="搜索文章标题…" />
        <button v-if="q" class="clear" title="清空" @click="q = ''">×</button>
      </label>

      <div v-if="tags.length" class="chips">
        <button class="chip" :class="{ on: tag === '' }" @click="pickTag('')">全部</button>
        <button
          v-for="t in tags"
          :key="t.tag"
          class="chip"
          :class="{ on: tag === t.tag }"
          @click="pickTag(t.tag)"
        >
          {{ t.tag }} <i>{{ t.n }}</i>
        </button>
      </div>
    </div>

    <div class="grid">
      <PostCard v-for="p in posts" :key="p.id" :post="p" />
    </div>

    <p v-if="!posts.length && !loading" class="empty">
      {{ q.trim() || tag ? '没有找到匹配的文章，换个关键词试试。' : '还没有文章，来写第一篇吧。' }}
    </p>

    <button v-if="posts.length < total" class="pill ghost more" :disabled="loading" @click="load(true)">
      {{ loading ? '加载中…' : '加载更多' }}
    </button>
  </div>
</template>

<style scoped>
.page {
  max-width: 860px;
  margin: 0 auto;
  padding: 48px 20px 80px;
}

.head {
  display: flex;
  align-items: flex-end;
  gap: 18px;
  margin-bottom: 18px;
}

.head h1 {
  font-size: 26px;
  letter-spacing: -0.5px;
}

.head p {
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted);
}

.head .pill {
  margin-left: auto;
}

.back {
  font-size: 12px;
  color: #6d8398;
  align-self: flex-start;
  padding-top: 6px;
}

.tools {
  margin-bottom: 20px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 14px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.9);
  color: #8ba0b3;
}

.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: none;
  background: transparent;
  font-size: 13px;
  color: var(--ink);
}

.search .clear {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  font-size: 15px;
  line-height: 1;
  color: #8ba0b3;
  background: rgba(255, 255, 255, 0.8);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  padding: 5px 11px;
  border-radius: 99px;
  font-size: 11px;
  color: #6d8398;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.85);
}

.chip i {
  margin-left: 3px;
  font-style: normal;
  font-size: 10px;
  color: #a3b5c6;
}

.chip.on {
  color: #fff;
  border-color: transparent;
  background: linear-gradient(135deg, #5acbe9, #4c9fe4);
}

.chip.on i {
  color: rgba(255, 255, 255, 0.8);
}

.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.empty {
  padding: 30px 0;
  text-align: center;
  font-size: 12px;
  color: var(--faint);
}

.more {
  display: flex;
  margin: 24px auto 0;
}

@media (max-width: 720px) {
  .grid {
    grid-template-columns: 1fr;
  }

  .head {
    flex-wrap: wrap;
  }
}
</style>
