<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { api, type PostItem } from '../api';
import PostCard from '../components/PostCard.vue';

const posts = ref<PostItem[]>([]);
const total = ref(0);
const loading = ref(false);

async function load(more = false) {
  if (loading.value) return;
  loading.value = true;
  try {
    const offset = more ? posts.value.length : 0;
    const res = await api.get<{ posts: PostItem[]; total: number }>(`/posts?limit=12&offset=${offset}`);
    posts.value = more ? [...posts.value, ...res.posts] : res.posts;
    total.value = res.total;
  } finally {
    loading.value = false;
  }
}

onMounted(() => load());
</script>

<template>
  <div class="page">
    <header class="head">
      <router-link to="/" class="back">← 首页</router-link>
      <div>
        <h1>全部文章</h1>
        <p>共 {{ total }} 篇，慢慢看。</p>
      </div>
      <router-link to="/write" class="pill primary">写一篇</router-link>
    </header>

    <div class="grid">
      <PostCard v-for="p in posts" :key="p.id" :post="p" />
    </div>

    <p v-if="!posts.length && !loading" class="empty">还没有文章，来写第一篇吧。</p>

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
  margin-bottom: 26px;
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
