<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { api, type Attachment, type PostItem } from '../api';
import { notify } from '../toast';
import Icon from '../components/Icon.vue';
import BgmMini from '../components/BgmMini.vue';

const route = useRoute();
const router = useRouter();

const id = computed(() => (route.params.id ? String(route.params.id) : ''));
const editing = computed(() => !!id.value);

const CATEGORIES = ['未分类', '技术', '生活', '设计', '读书', '随笔'];

function nowLocal(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 本地时间 input 值 → UTC 字符串（存库统一用 UTC，展示时才转本地） */
function toUtcString(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

/** UTC 字符串 → 本地 datetime-local 值 */
function fromUtcString(utc: string): string {
  const d = new Date(utc.replace(' ', 'T') + 'Z');
  if (Number.isNaN(d.getTime())) return nowLocal();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const form = ref({
  title: '',
  content: '',
  slug: '',
  excerpt: '',
  cover: '',
  coverThumb: '',
  tags: [] as string[],
  category: '未分类',
  publishedAt: nowLocal(),
  hidden: false,
  attachments: [] as Attachment[],
  status: 'published' as 'published' | 'draft',
});

const preview = ref(false);
const saving = ref(false);
const tagInput = ref('');

const ta = ref<HTMLTextAreaElement | null>(null);
const coverInput = ref<HTMLInputElement | null>(null);
const imageInput = ref<HTMLInputElement | null>(null);
const mdInput = ref<HTMLInputElement | null>(null);
const attachInput = ref<HTMLInputElement | null>(null);

const html = computed(() =>
  DOMPurify.sanitize(marked.parse(form.value.content || '', { async: false }) as string)
);
const chars = computed(() => form.value.content.length);
const minutes = computed(() => Math.max(1, Math.round(chars.value / 350)));

/* ---------------- 文本操作 ---------------- */
function surround(before: string, after = '') {
  const el = ta.value;
  if (!el) return;
  const s = el.selectionStart;
  const e = el.selectionEnd;
  const sel = form.value.content.slice(s, e) || '文字';
  const text = form.value.content;
  form.value.content = text.slice(0, s) + before + sel + after + text.slice(e);
  nextTick(() => {
    el.focus();
    el.setSelectionRange(s + before.length, s + before.length + sel.length);
  });
}

function prefixLines(prefix: string) {
  const el = ta.value;
  if (!el) return;
  const text = form.value.content;
  const s = el.selectionStart;
  const e = el.selectionEnd;
  const start = text.lastIndexOf('\n', s - 1) + 1;
  let end = text.indexOf('\n', e);
  if (end === -1) end = text.length;

  const block = text
    .slice(start, end)
    .split('\n')
    .map((line) => (line.startsWith(prefix) ? line : prefix + line))
    .join('\n');

  form.value.content = text.slice(0, start) + block + text.slice(end);
  nextTick(() => {
    el.focus();
    el.setSelectionRange(start, start + block.length);
  });
}

function insertBlock(block: string) {
  const el = ta.value;
  if (!el) return;
  const pos = el.selectionStart;
  form.value.content =
    form.value.content.slice(0, pos) + block + form.value.content.slice(el.selectionEnd);
  nextTick(() => {
    el.focus();
    el.setSelectionRange(pos + block.length, pos + block.length);
  });
}

function undoRedo(cmd: 'undo' | 'redo') {
  ta.value?.focus();
  try {
    document.execCommand(cmd);
  } catch {
    /* 浏览器不支持就算了 */
  }
}

/* ---------------- 上传 ---------------- */
/**
 * 前端压缩：长边不超过 1600，转 webp 质量 0.82。
 * 截图动辄 2-4MB，压完通常 150-400KB，上传快、详情页也快。
 */
async function compressImage(file: File): Promise<File> {
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxWidth = 1600;
    const scale = Math.min(1, maxWidth / bitmap.width);

    if (scale === 1 && file.size <= 350 * 1024) return file;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.82)
    );
    if (!blob || blob.size >= file.size) return file;

    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.webp', {
      type: 'image/webp',
    });
  } catch {
    return file;
  }
}

async function uploadBlob(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/uploads', { method: 'POST', body: fd, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '上传失败');
  return data.url as string;
}

async function upload(file: File): Promise<string> {
  return uploadBlob(await compressImage(file));
}

function canvasToFile(bitmap: ImageBitmap, maxWidth: number, quality: number): Promise<File | null> {
  return new Promise((resolve) => {
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return resolve(null);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (b) => resolve(b ? new File([b], 'cover.webp', { type: 'image/webp' }) : null),
      'image/webp',
      quality
    );
  });
}

/** 截图后直接 Ctrl+V：把剪贴板里的图片传上去并插入正文 */
async function onPaste(ev: ClipboardEvent) {
  const items = ev.clipboardData?.items;
  if (!items || !items.length) return;

  const files: File[] = [];
  for (const item of Array.from(items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const f = item.getAsFile();
      if (f) files.push(f);
    }
  }
  if (!files.length) return;

  ev.preventDefault();
  for (const file of files) {
    try {
      const url = await upload(file);
      insertBlock(`\n![图片](${url})\n`);
    } catch (e: any) {
      notify.err(e.message ?? '图片上传失败');
    }
  }
}

async function onCover(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    // 同时产出大图（1600）和小图（480），列表用小的、详情用大的
    const bitmap = await createImageBitmap(file);
    const main = await canvasToFile(bitmap, 1600, 0.82);
    const thumb = await canvasToFile(bitmap, 480, 0.8);

    const url = await uploadBlob(main ?? file);
    const thumbUrl = thumb ? await uploadBlob(thumb) : url;

    form.value.cover = url;
    form.value.coverThumb = thumbUrl;
  } catch (e: any) {
    notify.err(e.message ?? '封面上传失败');
  }
}

async function onImage(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const url = await upload(file);
    insertBlock(`\n![图片](${url})\n`);
  } catch (e: any) {
    notify.err(e.message ?? '图片上传失败');
  } finally {
    (ev.target as HTMLInputElement).value = '';
  }
}

/* ---------------- 附件 ---------------- */
function fmtSize(bytes: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
  return (bytes / 1024 / 1024).toFixed(1) + ' MB';
}

async function uploadAttachment(file: File) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/files', { method: 'POST', body: fd, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '附件上传失败');
  return data as Attachment;
}

async function addFiles(files: File[]) {
  for (const file of files) {
    if (form.value.attachments.length >= 10) {
      notify.err('一篇最多 10 个附件');
      break;
    }
    try {
      form.value.attachments.push(await uploadAttachment(file));
    } catch (e: any) {
      notify.err(e.message ?? '附件上传失败');
    }
  }
}

async function onAttach(ev: Event) {
  const input = ev.target as HTMLInputElement;
  await addFiles(Array.from(input.files ?? []));
  input.value = '';
}

async function onDrop(ev: DragEvent) {
  await addFiles(Array.from(ev.dataTransfer?.files ?? []));
}

function removeAttachment(url: string) {
  form.value.attachments = form.value.attachments.filter((a) => a.url !== url);
}

async function onImportMd(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const text = await file.text();
  form.value.content = text;
  if (!form.value.title.trim()) {
    const firstHeading = text.match(/^#\s+(.+)$/m);
    if (firstHeading) form.value.title = firstHeading[1].trim();
    else form.value.title = file.name.replace(/\.(md|markdown|txt)$/i, '');
  }
  (ev.target as HTMLInputElement).value = '';
}

/* ---------------- 标签 ---------------- */
function addTag() {
  const t = tagInput.value.trim().replace(/^#/, '');
  if (!t) return;
  if (form.value.tags.length >= 8) {
    notify.err('最多 8 个标签');
    return;
  }
  if (!form.value.tags.includes(t)) form.value.tags.push(t);
  tagInput.value = '';
}

function removeTag(t: string) {
  form.value.tags = form.value.tags.filter((x) => x !== t);
}

/* ---------------- 保存 ---------------- */
async function save(status: 'published' | 'draft') {
  if (saving.value) return;
  if (!form.value.title.trim()) {
    notify.err('标题不能为空');
    return;
  }
  saving.value = true;

  const payload = {
    title: form.value.title.trim(),
    content: form.value.content,
    status,
    slug: form.value.slug.trim() || null,
    excerpt: form.value.excerpt.trim(),
    cover: form.value.cover || null,
    coverThumb: form.value.coverThumb || null,
    tags: form.value.tags,
    category: form.value.category || '未分类',
    publishedAt: toUtcString(form.value.publishedAt),
    hidden: form.value.hidden,
    attachments: form.value.attachments,
  };

  try {
    if (editing.value) {
      await api.put(`/posts/${id.value}`, payload);
      notify.ok(status === 'draft' ? '草稿已保存' : '文章已更新');
      router.push(status === 'draft' ? '/dashboard' : `/p/${id.value}`);
    } else {
      const { id: newId } = await api.post<{ id: number }>('/posts', payload);
      notify.ok(status === 'draft' ? '草稿已保存' : '文章已发布');
      router.push(status === 'draft' ? '/dashboard' : `/p/${newId}`);
    }
  } catch (e: any) {
    notify.err(e?.message ?? '保存失败');
  } finally {
    saving.value = false;
  }
}

/* ---------------- 初始化 ---------------- */
onMounted(async () => {
  if (!editing.value) return;
  try {
    const { post } = await api.get<{ post: PostItem }>(`/posts/${id.value}`);
    form.value = {
      title: post.title,
      content: post.content ?? '',
      slug: post.slug ?? '',
      excerpt: post.excerpt ?? '',
      cover: post.cover ?? '',
      coverThumb: post.coverThumb ?? '',
      tags: post.tags ?? [],
      category: post.category ?? '未分类',
      publishedAt: post.publishedAt ? fromUtcString(post.publishedAt) : nowLocal(),
      hidden: !!post.hidden,
      attachments: post.attachments ?? [],
      status: post.status === 'draft' ? 'draft' : 'published',
    };
  } catch {
    notify.err('文章加载失败');
  }
});
</script>

<template>
  <div class="edit-page" @keydown.ctrl.s.prevent="save('draft')">
    <!-- 顶部操作条 -->
    <header class="topbar">
      <router-link to="/dashboard" class="back">← 工作台</router-link>
      <span class="badge">{{ editing ? '编辑文章' : '新文章' }}</span>
      <BgmMini class="bgm-mini" />

      <div class="ops">
        <label class="pill ghost mini">
          <Icon name="doc" :size="13" /> 导入 MD
          <input ref="mdInput" type="file" accept=".md,.markdown,.txt" hidden @change="onImportMd" />
        </label>
        <button class="pill ghost mini" @click="preview = !preview">
          {{ preview ? '继续写' : '预览' }}
        </button>
        <button class="pill ghost mini" :disabled="saving" @click="save('draft')">存草稿</button>
        <button class="pill primary mini" :disabled="saving" @click="save('published')">
          {{ saving ? '保存中…' : editing ? '更新' : '发布' }}
        </button>
      </div>
    </header>

    <main class="layout">
      <!-- 编辑区 -->
      <section class="card doc">
        <input v-model="form.title" class="title" placeholder="文章标题" maxlength="120" />

        <div class="toolbar">
          <button title="撤销" @click="undoRedo('undo')"><Icon name="undo" :size="15" /></button>
          <button title="重做" @click="undoRedo('redo')"><Icon name="redo" :size="15" /></button>
          <span class="sep" />
          <button title="一级标题" class="txt" @click="prefixLines('# ')">H1</button>
          <button title="二级标题" class="txt" @click="prefixLines('## ')">H2</button>
          <button title="三级标题" class="txt" @click="prefixLines('### ')">H3</button>
          <span class="sep" />
          <button title="加粗" class="txt b" @click="surround('**', '**')">B</button>
          <button title="斜体" class="txt i" @click="surround('*', '*')">I</button>
          <button title="删除线" class="txt s" @click="surround('~~', '~~')">S</button>
          <button title="行内代码" class="txt" @click="surround('`', '`')">&lt;/&gt;</button>
          <span class="sep" />
          <button title="引用" @click="prefixLines('> ')"><Icon name="quote" :size="15" /></button>
          <button title="无序列表" @click="prefixLines('- ')"><Icon name="list" :size="15" /></button>
          <button title="有序列表" @click="prefixLines('1. ')"><Icon name="ordered" :size="15" /></button>
          <button title="任务列表" @click="prefixLines('- [ ] ')"><Icon name="task" :size="15" /></button>
          <button title="分割线" @click="insertBlock('\n---\n')"><Icon name="hr" :size="15" /></button>
          <span class="sep" />
          <button title="插入图片" @click="imageInput?.click()"><Icon name="image" :size="15" /></button>
          <button title="插入链接" @click="surround('[', '](https://)')"><Icon name="link" :size="15" /></button>
          <button title="代码块" class="txt" @click="insertBlock('\n```\n代码\n```\n')">{ }</button>

          <input ref="imageInput" type="file" accept="image/*" hidden @change="onImage" />
          <span class="count">{{ chars }} 字 · 约 {{ minutes }} 分钟</span>
        </div>

        <div v-if="!preview" class="editor-wrap">
          <textarea
            ref="ta"
            v-model="form.content"
            class="content"
            placeholder="正文支持 Markdown：**加粗**、# 标题、> 引用、- 列表、```代码``` …&#10;&#10;截图后直接 Ctrl + V 粘贴进来，会自动压缩并上传。&#10;本地图片可以点工具栏的图片按钮上传。"
            spellcheck="false"
            @paste="onPaste"
          />
        </div>
        <div v-else class="preview md">
          <div v-html="html || '<p class=\'tiny\'>还没有内容</p>'" />
        </div>
      </section>

      <!-- 右侧设置 -->
      <aside class="side">
        <section class="card coverbox">
          <div class="eyebrow">封面</div>
          <div class="cover" :class="{ empty: !form.cover }" @click="coverInput?.click()">
            <img v-if="form.cover" :src="form.cover" alt="封面" />
            <span v-else><Icon name="cover" :size="18" /> 点击上传封面</span>
          </div>
          <button v-if="form.cover" class="remove" @click="form.cover = ''; form.coverThumb = ''">
            <Icon name="x" :size="11" /> 移除
          </button>
          <input ref="coverInput" type="file" accept="image/*" hidden @change="onCover" />
        </section>

        <section class="card settings">
          <div class="eyebrow">文章设置</div>

          <label class="row">
            <span>Slug</span>
            <input v-model="form.slug" placeholder="标题的英文短链（可留空）" maxlength="60" />
          </label>

          <label class="row">
            <span>摘要</span>
            <textarea
              v-model="form.excerpt"
              rows="2"
              maxlength="160"
              placeholder="一句话简介，会显示在列表里（留空自动截取正文）"
            />
          </label>

          <div class="row">
            <span>标签</span>
            <div v-if="form.tags.length" class="tags">
              <span v-for="t in form.tags" :key="t" class="tag">
                #{{ t }}<i @click="removeTag(t)">×</i>
              </span>
            </div>
            <input
              v-model="tagInput"
              class="tag-input"
              placeholder="添加标签（按回车）"
              maxlength="20"
              @keydown.enter.prevent="addTag"
            />
          </div>

          <label class="row">
            <span>分类</span>
            <select v-model="form.category">
              <option v-for="c in CATEGORIES" :key="c" :value="c">{{ c }}</option>
            </select>
          </label>

          <label class="row">
            <span>日期</span>
            <input v-model="form.publishedAt" type="datetime-local" />
          </label>

          <label class="check">
            <input v-model="form.hidden" type="checkbox" />
            隐藏此文章（只有自己能看到）
          </label>
        </section>

        <section class="card attach">
          <div class="eyebrow">附件</div>
          <div
            class="drop"
            @click="attachInput?.click()"
            @dragover.prevent
            @drop.prevent="onDrop"
          >
            <Icon name="plus" :size="14" />
            点击或拖拽上传附件
          </div>

          <ul v-if="form.attachments.length" class="alist">
            <li v-for="a in form.attachments" :key="a.url">
              <a :href="a.url + '?download=' + encodeURIComponent(a.name)" target="_blank" rel="noopener">
                <Icon name="doc" :size="12" />
                <span class="an">{{ a.name }}</span>
              </a>
              <span class="as">{{ fmtSize(a.size) }}</span>
              <button class="del" @click.prevent="removeAttachment(a.url)">
                <Icon name="x" :size="10" />
              </button>
            </li>
          </ul>

          <input ref="attachInput" type="file" multiple hidden @change="onAttach" />
        </section>

        <p class="tip">
          支持 Markdown；截图可直接 <b>Ctrl + V</b> 粘贴进正文，图片会自动压缩成 WebP（长边 1600）。封面和插图都存在
          <code>/data/uploads</code>。
        </p>
      </aside>
    </main>
  </div>
</template>

<style scoped>
.edit-page {
  max-width: 1440px;
  margin: 0 auto;
  padding: 26px 28px 60px;
}

.topbar {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}

.back {
  font-size: 12px;
  color: #6d8398;
}

.bgm-mini {
  margin-left: 2px;
}

.badge {
  font-size: 10px;
  letter-spacing: 1px;
  color: #93a7b9;
  border: 1px solid rgba(255, 255, 255, 0.8);
  background: rgba(255, 255, 255, 0.5);
  border-radius: 99px;
  padding: 4px 10px;
}

.ops {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.ops .pill {
  cursor: pointer;
}

.alert {
  margin-bottom: 12px;
  padding: 9px 14px;
  border-radius: 12px;
  background: rgba(255, 232, 236, 0.9);
  color: #c94f66;
  font-size: 12px;
}

.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 20px;
  align-items: start;
}

/* ---------------- 编辑区 ---------------- */
.doc {
  display: flex;
  flex-direction: column;
  min-height: calc(100vh - 150px);
  padding: 22px 24px 8px;
}

.title {
  width: 100%;
  height: 56px;
  padding: 0 4px;
  border: 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.8);
  background: transparent;
  font-size: 25px;
  font-weight: 700;
  letter-spacing: -0.5px;
  outline: none;
}

.title::placeholder {
  color: #b7c6d4;
}

.toolbar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px;
  padding: 10px 2px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.7);
}

.toolbar button {
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  color: #6b8094;
  font-size: 11.5px;
  font-weight: 600;
}

.toolbar button:hover {
  background: rgba(255, 255, 255, 0.85);
  color: #2f4a62;
}

.toolbar button.txt.b { font-weight: 800; }
.toolbar button.txt.i { font-style: italic; font-family: Georgia, serif; font-size: 14px; }
.toolbar button.txt.s { text-decoration: line-through; }

.sep {
  width: 1px;
  height: 16px;
  margin: 0 6px;
  background: rgba(110, 145, 175, 0.22);
}

.count {
  margin-left: auto;
  padding-right: 4px;
  font-size: 10px;
  color: var(--faint);
}

.editor-wrap {
  flex: 1;
  display: flex;
  padding: 14px 4px 0;
}

.content {
  flex: 1;
  min-height: 46vh;
  border: 0;
  background: transparent;
  font-size: 14px;
  line-height: 1.95;
  color: #37506a;
  resize: none;
  outline: none;
}

.content::placeholder {
  color: #a9bac9;
  line-height: 2.1;
}

.preview {
  flex: 1;
  padding: 16px 6px 24px;
  overflow: auto;
  max-height: calc(100vh - 260px);
}

/* ---------------- 右侧 ---------------- */
.side {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.coverbox {
  padding: 16px 18px 18px;
}

.coverbox .eyebrow,
.settings .eyebrow {
  margin-bottom: 10px;
}

.cover {
  position: relative;
  width: 100%;
  aspect-ratio: 16 / 9;
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.6);
  border: 1px dashed rgba(120, 160, 195, 0.45);
  color: #93a9ba;
  font-size: 11px;
  cursor: pointer;
}

.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cover.empty:hover {
  background: rgba(255, 255, 255, 0.85);
}

.cover span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.remove {
  margin-top: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  color: #93a9ba;
}

.remove:hover {
  color: #c94f66;
}

.settings {
  padding: 16px 18px 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.row > span {
  font-size: 10.5px;
  color: #7d93a6;
  letter-spacing: 0.3px;
}

.row input,
.row textarea,
.row select {
  width: 100%;
  min-height: 36px;
  padding: 7px 11px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.95);
  background: rgba(255, 255, 255, 0.8);
  font-size: 11.5px;
  color: var(--ink);
  outline: none;
  resize: vertical;
  font-family: inherit;
}

.row input:focus,
.row textarea:focus,
.row select:focus {
  border-color: #9ed8ee;
  box-shadow: 0 0 0 3px rgba(94, 196, 226, 0.16);
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px;
  margin-bottom: 6px;
  border-radius: 12px;
  border: 1px dashed rgba(120, 160, 195, 0.4);
  background: rgba(255, 255, 255, 0.55);
}

.tag-input {
  width: 100%;
  min-height: 36px;
  padding: 7px 11px;
  border-radius: 11px;
  border: 1px solid rgba(255, 255, 255, 0.95);
  background: rgba(255, 255, 255, 0.8);
  font-size: 11.5px;
  color: var(--ink);
  outline: none;
}

.tag-input:focus {
  border-color: #9ed8ee;
  box-shadow: 0 0 0 3px rgba(94, 196, 226, 0.16);
}

.tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  border-radius: 7px;
  background: rgba(94, 196, 226, 0.16);
  color: #3f8ba8;
  font-size: 10.5px;
}

.tag i {
  font-style: normal;
  cursor: pointer;
  opacity: 0.65;
  font-size: 11px;
}

.tag i:hover {
  opacity: 1;
  color: #c94f66;
}

.check {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: #6d8398;
  cursor: pointer;
}

.tip {
  font-size: 10px;
  line-height: 1.7;
  color: #9fb4c5;
  padding: 0 4px;
}

/* ---------------- 附件 ---------------- */
.attach {
  padding: 16px 18px 18px;
}

.attach .eyebrow {
  margin-bottom: 10px;
}

.drop {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 56px;
  border-radius: 14px;
  border: 1px dashed rgba(120, 160, 195, 0.45);
  background: rgba(255, 255, 255, 0.55);
  color: #93a9ba;
  font-size: 11px;
  cursor: pointer;
}

.drop:hover {
  background: rgba(255, 255, 255, 0.85);
  color: #5f88a5;
}

.alist {
  margin-top: 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.alist li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.9);
  font-size: 11px;
}

.alist a {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  flex: 1;
  color: #4b6d86;
}

.alist a:hover {
  color: var(--accent-d);
}

.an {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.as {
  flex: none;
  font-size: 9.5px;
  color: var(--faint);
}

.del {
  flex: none;
  display: flex;
  color: #b0c2d1;
}

.del:hover {
  color: #c94f66;
}

.tip code {
  background: rgba(255, 255, 255, 0.7);
  border-radius: 4px;
  padding: 1px 5px;
}

@media (max-width: 1080px) {
  .layout {
    grid-template-columns: 1fr;
  }

  .doc {
    min-height: 60vh;
  }
}

/* 窄屏：操作按钮太多会撑破一行，换成可换行的小屏布局 */
@media (max-width: 720px) {
  .edit-page {
    width: 100%;
    padding: 16px 14px 40px;
  }

  .topbar {
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 12px;
  }

  .ops {
    margin-left: 0;
    width: 100%;
    flex-wrap: wrap;
    gap: 6px;
  }

  .doc {
    padding: 16px 16px 8px;
  }
}
</style>
