<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api, type PostItem } from '../api';
import { useAuth } from '../stores/auth';
import Icon from '../components/Icon.vue';

const auth = useAuth();
const posts = ref<PostItem[]>([]);
const loading = ref(true);

function toDate(iso: string): Date {
  return new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
}

function mmdd(iso: string): string {
  const d = toDate(iso);
  if (Number.isNaN(d.getTime())) return '--';
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 按年份分组，年份内按时间倒序 */
const groups = computed(() => {
  const map = new Map<number, PostItem[]>();
  for (const p of posts.value) {
    const d = toDate(p.publishedAt || p.createdAt);
    const y = Number.isNaN(d.getTime()) ? 0 : d.getFullYear();
    if (!map.has(y)) map.set(y, []);
    map.get(y)!.push(p);
  }
  return [...map.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([year, items]) => ({
      year,
      items: items.sort(
        (a, b) =>
          toDate(b.publishedAt || b.createdAt).getTime() -
          toDate(a.publishedAt || a.createdAt).getTime()
      ),
    }));
});

const total = computed(() => posts.value.length);

onMounted(async () => {
  if (!auth.ready) await auth.fetchMe();
  try {
    const { posts: list } = await api.get<{ posts: PostItem[] }>('/posts/mine');
    posts.value = list;
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="page">
    <header class="head">
      <router-link to="/dashboard" class="back">← 工作台</router-link>
      <div>
        <h1>近期文章</h1>
        <p>你写过的 {{ total }} 篇，按时间排在一起。</p>
      </div>
      <router-link to="/write" class="pill primary mini">写一篇</router-link>
    </header>

    <section v-if="groups.length" class="card list">
      <div v-for="g in groups" :key="g.year" class="year-block">
        <div class="year">
          <b>{{ g.year }}</b>
          <span>{{ g.items.length }} 篇</span>
          <i class="rule" />
        </div>

        <router-link v-for="p in g.items" :key="p.id" :to="`/p/${p.id}`" class="row">
          <span class="date">{{ mmdd(p.publishedAt || p.createdAt) }}</span>
          <span class="rail"><i /></span>
          <span class="title">
            {{ p.title }}
            <em v-if="p.status === 'draft'">草稿</em>
            <em v-else-if="p.hidden" class="hidden">隐藏</em>
          </span>
          <span class="tags">
            <span v-for="t in (p.tags || []).slice(0, 2)" :key="t">#{{ t }}</span>
          </span>
        </router-link>
      </div>
    </section>

    <p v-else-if="!loading" class="empty">
      还没有文章，<router-link to="/write" class="link">写第一篇</router-link>吧
    </p>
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

.list {
  padding: 22px 26px 26px;
}

.year-block + .year-block {
  margin-top: 8px;
}

.year {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 0 8px;
}

.year b {
  font-family: 'Segoe UI', sans-serif;
  font-size: 15px;
  font-weight: 600;
  color: var(--ink-2);
  letter-spacing: 0.5px;
}

.year span {
  font-size: 10.5px;
  color: var(--faint);
}

.year .rule {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, rgba(120, 160, 195, 0.25), transparent);
}

/* 时间轴行 */
.row {
  display: flex;
  align-items: stretch;
  gap: 12px;
  padding: 0 8px;
  margin: 0 -8px;
  border-radius: 10px;
  transition: background 0.15s ease;
}

.row:hover {
  background: rgba(255, 255, 255, 0.55);
}

.date {
  width: 48px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  font-size: 10.5px;
  color: #9db0c1;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.3px;
}

.rail {
  position: relative;
  width: 14px;
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
}

.rail::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: rgba(110, 155, 195, 0.45);
}

.rail i {
  position: relative;
  z-index: 1;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #b9cde0;
  transition: background 0.15s ease, box-shadow 0.15s ease;
}

.row:hover .rail i {
  background: #4fc3e3;
  box-shadow: 0 0 0 4px rgba(79, 195, 227, 0.14);
}

.title {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 0;
  font-size: 12.5px;
  color: #3f5468;
  line-height: 1.5;
}

.row:hover .title {
  color: var(--accent-d);
}

.title em {
  flex: none;
  font-style: normal;
  font-size: 9px;
  padding: 1px 6px;
  border-radius: 5px;
  color: #b98a3e;
  background: rgba(242, 180, 92, 0.18);
}

.title em.hidden {
  color: #7d93a6;
  background: rgba(120, 160, 195, 0.16);
}

.tags {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 180px;
  overflow: hidden;
}

.tags span {
  font-size: 10px;
  color: #93a9ba;
  white-space: nowrap;
}

.empty {
  padding: 50px 0;
  text-align: center;
  font-size: 12px;
  color: var(--faint);
}

.link {
  color: var(--accent-d);
}

@media (max-width: 640px) {
  .tags {
    display: none;
  }

  .list {
    padding: 16px 14px;
  }
}
</style>
