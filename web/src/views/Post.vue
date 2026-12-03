<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { api, fmtDate, ApiError, type PostItem } from '../api';
import { useAuth } from '../stores/auth';
import { socialIcon } from '../socials';
import Avatar from '../components/Avatar.vue';
import Icon from '../components/Icon.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuth();

const post = ref<PostItem | null>(null);
const loading = ref(true);
const notFound = ref(false);
const liking = ref(false);

const isOwner = computed(() => !!post.value && post.value.author.id === auth.user?.id);

/** 渲染 Markdown，同时给标题加 id、抽取目录 */
const rendered = computed(() => {
  const raw = post.value?.content ?? '';
  if (!raw) return { html: '', toc: [] as { level: number; text: string; id: string }[] };

  const htmlStr = marked.parse(raw, { async: false }) as string;
  const dom = new DOMParser().parseFromString(htmlStr, 'text/html');
  const toc: { level: number; text: string; id: string }[] = [];
  const used = new Map<string, number>();

  // 正文里如果第一行又写了一遍标题，就不再重复显示
  const first = dom.querySelector('h1');
  if (first && (first.textContent || '').trim() === (post.value?.title ?? '').trim()) {
    first.remove();
  }

  dom.querySelectorAll('h1, h2, h3').forEach((el) => {
    const text = (el.textContent || '').trim();
    if (!text) return;
    let id =
      text
        .toLowerCase()
        .replace(/[^\w\u4e00-\u9fa5]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'section';
    const n = used.get(id) ?? 0;
    used.set(id, n + 1);
    if (n) id = `${id}-${n}`;
    el.id = id;
    toc.push({ level: Number(el.tagName.slice(1)), text, id });
  });

  return { html: DOMPurify.sanitize(dom.body.innerHTML), toc };
});

const readingMinutes = computed(() => {
  const len = post.value?.content?.length ?? 0;
  return Math.max(1, Math.round(len / 350));
});

async function load() {
  loading.value = true;
  try {
    const res = await api.get<{ post: PostItem }>(`/posts/${route.params.id}`);
    post.value = res.post;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) notFound.value = true;
  } finally {
    loading.value = false;
  }
}

async function toggleLike() {
  if (!post.value || liking.value) return;
  if (!auth.loggedIn) {
    router.push({ name: 'login', query: { next: route.fullPath } });
    return;
  }
  liking.value = true;
  try {
    const res = await api.post<{ liked: boolean; likes: number }>(`/posts/${post.value.id}/like`);
    post.value.liked = res.liked;
    post.value.likes = res.likes;
  } finally {
    liking.value = false;
  }
}

async function remove() {
  if (!post.value) return;
  if (!confirm('确定删除这篇文章吗？删除后无法恢复。')) return;
  try {
    await api.del(`/posts/${post.value.id}`);
    router.replace('/dashboard');
  } catch (e: any) {
    alert(e?.message ?? '删除失败');
  }
}

/** 导出成带 front-matter 的 Markdown 文件 */
function exportMarkdown() {
  const p = post.value;
  if (!p) return;

  const lines: string[] = ['---', `title: ${p.title}`];
  const date = (p.publishedAt || p.createdAt || '').slice(0, 10);
  if (date) lines.push(`date: ${date}`);
  if (p.category) lines.push(`category: ${p.category}`);
  if (p.tags?.length) lines.push(`tags: [${p.tags.join(', ')}]`);
  if (p.slug) lines.push(`slug: ${p.slug}`);
  lines.push('---', '');

  let body = (p.content || '').trim();
  // 正文第一行如果又写了一遍标题，导出时去掉，避免和 front-matter 重复
  const firstLine = body.split('\n', 1)[0] ?? '';
  if (firstLine.startsWith('# ') && firstLine.slice(2).trim() === p.title.trim()) {
    body = body.slice(firstLine.length).trimStart();
  }
  lines.push(body);

  if (p.attachments?.length) {
    lines.push('', '## 附件', '');
    for (const a of p.attachments) lines.push(`- [${a.name}](${location.origin}${a.url})`);
  }

  const safe = p.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'post';
  const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safe}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

onMounted(load);
</script>

<template>
  <div class="page">
    <div class="topbar">
      <router-link to="/posts" class="back">← 全部文章</router-link>
      <button v-if="post" class="pill ghost mini" @click="exportMarkdown">
        <Icon name="download" :size="12" /> 导出 MD
      </button>
      <router-link v-if="isOwner" :to="`/write/${post?.id}`" class="pill ghost mini">编辑</router-link>
    </div>

    <p v-if="loading" class="state">加载中…</p>
    <p v-else-if="notFound" class="state">这篇文章不见了。</p>

    <div v-else-if="post" class="layout">
      <!-- 正文 -->
      <article class="card post">
        <header>
          <Avatar
            :name="post.author.displayName"
            :src="post.author.avatar"
            :size="40"
            :ring="post.author.avatarRing"
          />
          <div class="who">
            <b>{{ post.author.displayName }}</b>
            <span>{{ fmtDate(post.publishedAt || post.createdAt) }} · 约 {{ readingMinutes }} 分钟</span>
          </div>
          <div v-if="isOwner" class="ops">
            <button class="pill ghost mini danger" @click="remove">删除</button>
          </div>
        </header>

        <h1>{{ post.title }}</h1>

        <div class="meta-row">
          <span class="chip">{{ post.category || '未分类' }}</span>
          <span v-if="post.hidden" class="chip warm">仅自己可见</span>
          <span v-for="t in post.tags" :key="t" class="tag">#{{ t }}</span>
        </div>

        <div class="md" v-html="rendered.html" />

        <!-- 附件 -->
        <section v-if="post.attachments?.length" class="attachments">
          <div class="eyebrow">附件</div>
          <a
            v-for="a in post.attachments"
            :key="a.url"
            class="afile"
            :href="a.url + '?download=' + encodeURIComponent(a.name)"
          >
            <Icon name="doc" :size="14" />
            <span class="an">{{ a.name }}</span>
            <span class="as">{{ a.size ? (a.size / 1024).toFixed(0) + ' KB' : '' }}</span>
          </a>
        </section>

        <footer class="pfoot">
          <button class="like" :class="{ on: post.liked }" @click="toggleLike">
            <Icon name="heart" :size="16" /> {{ post.likes }}
          </button>
          <span class="tiny">喜欢就用行动告诉作者</span>
        </footer>
      </article>

      <!-- 右侧：作者 / 封面 / 摘要 / 目录 -->
      <aside class="side">
        <div class="card author-card">
          <div class="a-head">
            <Avatar
              :name="post.author.displayName"
              :src="post.author.avatar"
              :size="36"
              :ring="post.author.avatarRing"
            />
            <span class="a-who">
              <b>{{ post.author.displayName }}</b>
              <i v-if="post.author.title" class="a-title">{{ post.author.title }}</i>
              <i>@{{ post.author.username }}</i>
            </span>
          </div>
          <div v-if="post.author.socials?.length" class="a-socials">
            <a
              v-for="s in post.author.socials"
              :key="s.url"
              :href="s.url"
              target="_blank"
              rel="noopener noreferrer"
              class="a-soc"
              :title="s.label || s.type"
            >
              <Icon :name="socialIcon(s.type)" :size="13" />
              <span>{{ s.label || s.type }}</span>
            </a>
          </div>
        </div>

        <div v-if="post.cover" class="card cover-card">
          <img :src="post.cover" alt="封面" />
        </div>

        <div v-if="post.excerpt" class="card excerpt-card">
          <div class="eyebrow">摘要</div>
          <p>{{ post.excerpt }}</p>
        </div>

        <nav v-if="rendered.toc.length" class="card toc-card">
          <div class="eyebrow">目录</div>
          <a
            v-for="item in rendered.toc"
            :key="item.id"
            :href="`#${item.id}`"
            class="toc-item"
            :class="`lv${item.level}`"
          >
            {{ item.text }}
          </a>
        </nav>

        <button class="like-fab" :class="{ on: post.liked }" @click="toggleLike">
          <Icon name="heart" :size="18" />
        </button>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.page {
  max-width: 1160px;
  margin: 0 auto;
  padding: 34px 22px 80px;
}

.topbar {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.back {
  font-size: 12px;
  color: #6d8398;
}

.topbar .pill {
  margin-left: auto;
}

.state {
  padding: 60px 0;
  text-align: center;
  font-size: 12px;
  color: var(--faint);
}

.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 284px;
  gap: 30px;
  align-items: start;
}

/* 正文 */
.post {
  padding: 28px 32px 24px;
}

header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 18px;
}

.who {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.who b {
  font-size: 12.5px;
  font-weight: 600;
}

.who span {
  font-size: 10.5px;
  color: var(--faint);
}

.ops {
  margin-left: auto;
}

.danger:hover {
  color: #c94f66;
}

h1 {
  font-size: 27px;
  line-height: 1.45;
  letter-spacing: -0.6px;
  margin-bottom: 12px;
}

.meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 22px;
}

.tag {
  font-size: 10.5px;
  color: #5b93b3;
  background: rgba(255, 255, 255, 0.65);
  border: 1px solid rgba(255, 255, 255, 0.9);
  border-radius: 8px;
  padding: 3px 8px;
}

.md {
  font-size: 14.5px;
}

.md :deep(h1),
.md :deep(h2),
.md :deep(h3) {
  scroll-margin-top: 20px;
}

/* 附件 */
.attachments {
  margin-top: 30px;
  padding: 14px 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.85);
}

.attachments .eyebrow {
  margin-bottom: 8px;
}

.afile {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  font-size: 11.5px;
  color: #4b6d86;
}

.afile:hover {
  color: var(--accent-d);
}

.an {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.as {
  font-size: 10px;
  color: var(--faint);
}

.pfoot {
  margin-top: 28px;
  padding-top: 18px;
  border-top: 1px solid rgba(255, 255, 255, 0.7);
  display: flex;
  align-items: center;
  gap: 12px;
}

.like {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 36px;
  padding: 0 16px;
  border-radius: 999px;
  font-size: 12.5px;
  color: #7a8fa3;
  background: rgba(255, 255, 255, 0.7);
  border: 1px solid rgba(255, 255, 255, 0.9);
}

.like.on {
  color: #ef6d8b;
  background: rgba(255, 235, 240, 0.9);
}

/* 右侧栏 */
.side {
  position: sticky;
  top: 22px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* 作者卡 */
.author-card {
  padding: 14px 16px;
}

.a-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.a-who {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.a-who b {
  font-size: 12.5px;
  font-weight: 600;
}

.a-who i {
  font-style: normal;
  font-size: 10px;
  color: var(--faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.a-who .a-title {
  align-self: flex-start;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 9px;
  color: #b07a2a;
  background: rgba(242, 180, 92, 0.22);
}

.a-socials {
  margin-top: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.a-soc {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  padding: 5px 9px;
  border-radius: 999px;
  font-size: 10.5px;
  color: #5b768c;
  background: rgba(255, 255, 255, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.9);
}

.a-soc span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.a-soc:hover {
  color: var(--accent-d);
  background: #fff;
}

.cover-card {
  padding: 10px;
}

.cover-card img {
  width: 100%;
  border-radius: 16px;
  display: block;
  object-fit: cover;
}

.excerpt-card,
.toc-card {
  padding: 16px 18px;
}

.excerpt-card p {
  margin-top: 8px;
  font-size: 11.5px;
  line-height: 1.8;
  color: var(--muted);
}

.toc-item {
  display: block;
  padding: 5px 0;
  font-size: 11.5px;
  color: #6d8398;
  line-height: 1.5;
}

.toc-item:hover {
  color: var(--accent-d);
}

.toc-item.lv2 {
  padding-left: 10px;
  color: #5f7d94;
}

.toc-item.lv3 {
  padding-left: 20px;
  font-size: 11px;
  color: #8ba1b3;
}

.like-fab {
  width: 40px;
  height: 40px;
  margin-left: 4px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #ef8fa3;
  background: rgba(255, 255, 255, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: var(--sh-s);
}

.like-fab.on {
  color: #ef5f80;
  background: rgba(255, 235, 240, 0.95);
}

@media (max-width: 960px) {
  .layout {
    grid-template-columns: 1fr;
  }

  .side {
    position: static;
    order: -1;
  }

  .post {
    padding: 22px 18px;
  }

  h1 {
    font-size: 22px;
  }
}
</style>
