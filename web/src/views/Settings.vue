<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuth } from '../stores/auth';
import { api } from '../api';
import { applyFavicon } from '../site';
import { MAX_SOCIALS, SOCIAL_OPTIONS, socialLabel, type SocialLink } from '../socials';
import { notify } from '../toast';
import Avatar from '../components/Avatar.vue';
import Icon from '../components/Icon.vue';

const auth = useAuth();
const router = useRouter();

type Tab = 'profile' | 'security' | 'site';
const tab = ref<Tab>('profile');

const profile = ref({
  displayName: '',
  username: '',
  bio: '',
  avatar: '',
  socials: [] as SocialLink[],
});
const pwd = ref({ oldPassword: '', newPassword: '', confirm: '' });
const site = ref({
  name: '',
  description: '',
  icp: '',
  footer: '',
  about: '',
  background: '',
  favicon: '',
  ownerId: null as number | null,
  canManage: false,
});

const canManageSite = computed(() => site.value.canManage);
const claiming = ref(false);

const isOwner = computed(() => auth.user?.id === 1);
const saving = ref(false);
const avatarInput = ref<HTMLInputElement | null>(null);
const bgInput = ref<HTMLInputElement | null>(null);
const faviconInput = ref<HTMLInputElement | null>(null);

const deletePwd = ref('');
const deleting = ref(false);

const bindEmail = ref('');
const binding = ref(false);

/** 发送验证邮件，点邮件里的链接才会真正绑定 */
async function sendBindMail() {
  const email = bindEmail.value.trim();
  if (!email) {
    notify.err('请输入邮箱');
    return;
  }
  binding.value = true;
  try {
    const res = await api.post<{ ok: boolean; email: string }>('/me/email', { email });
    notify.ok(`验证邮件已发到 ${res.email}，点邮件里的链接完成绑定`);
    bindEmail.value = '';
  } catch (e: any) {
    notify.err(e?.message ?? '发送失败');
  } finally {
    binding.value = false;
  }
}

/** 把图片画到 canvas 上再导出 WebP */
async function toWebp(file: File, maxWidth: number, quality = 0.82): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', quality));
    if (!blob) return file;
    return new File([blob], 'image.webp', { type: 'image/webp' });
  } catch {
    return file;
  }
}

async function uploadImage(file: File): Promise<string> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch('/api/uploads', { method: 'POST', body: fd, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '上传失败');
  return data.url as string;
}

async function onAvatar(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    profile.value.avatar = await uploadImage(await toWebp(file, 320, 0.9));
    await saveProfile();
  } catch (e: any) {
    notify.err(e.message ?? '头像上传失败');
  }
}

async function onBackground(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    site.value.background = await uploadImage(await toWebp(file, 1920, 0.8));
    await saveSite();
  } catch (e: any) {
    notify.err(e.message ?? '背景图上传失败');
  }
}

/** ICO 头校验：保留位 0、类型 1、至少一张图 */
function sniffIco(bytes: Uint8Array): boolean {
  if (bytes.length < 22) return false;
  if (bytes[0] !== 0 || bytes[1] !== 0 || bytes[2] !== 1 || bytes[3] !== 0) return false;
  const count = bytes[4] | (bytes[5] << 8);
  return count >= 1 && count <= 64;
}

/** PNG 头 + IHDR */
function sniffPng(bytes: Uint8Array): boolean {
  if (bytes.length < 24) return false;
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) if (bytes[i] !== sig[i]) return false;
  return bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
}

async function onFavicon(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;

  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  if (ext !== '.ico' && ext !== '.png') {
    notify.err('网站图标只支持 .ico 或 .png 格式');
    return;
  }
  if (file.size > 512 * 1024) {
    notify.err('图标文件不能超过 512KB');
    return;
  }
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const valid = ext === '.ico' ? sniffIco(head) : sniffPng(head);
  if (!valid) {
    notify.err(`这个文件不是有效的 ${ext === '.ico' ? 'ICO' : 'PNG'} 图标，已拒绝上传`);
    return;
  }

  saving.value = true;
  try {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/uploads/icon', {
      method: 'POST',
      body: fd,
      credentials: 'include',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || '上传失败');

    site.value.favicon = data.url;
    await api.put('/site', { ...site.value });
    applyFavicon(data.url);
    notify.ok('网站图标已更新，刷新一下标签页就能看到');
  } catch (e: any) {
    notify.err(e?.message ?? '图标上传失败');
  } finally {
    saving.value = false;
  }
}

async function clearFavicon() {
  site.value.favicon = '';
  await saveSite();
  applyFavicon('');
  notify.ok('已恢复默认图标');
}

function addSocial() {
  profile.value.socials.push({ type: 'github', label: '', url: '' });
}

function onSocialType(s: SocialLink) {
  if (!s.label.trim()) s.label = socialLabel(s.type);
}

async function saveProfile() {
  if (saving.value) return;
  saving.value = true;
  try {
    const { user } = await api.patch<{ user: any }>('/auth/me', {
      displayName: profile.value.displayName.trim(),
      username: profile.value.username.trim(),
      bio: profile.value.bio,
      avatar: profile.value.avatar || null,
      socials: profile.value.socials,
    });
    auth.user = user;
    if (user?.socials) profile.value.socials = user.socials;
    notify.ok('资料已保存');
  } catch (e: any) {
    notify.err(e?.message ?? '保存失败');
  } finally {
    saving.value = false;
  }
}

async function changePassword() {
  if (saving.value) return;
  if (pwd.value.newPassword !== pwd.value.confirm) {
    notify.err('两次输入的新密码不一致');
    return;
  }
  saving.value = true;
  try {
    await api.post('/auth/password', {
      oldPassword: pwd.value.oldPassword,
      newPassword: pwd.value.newPassword,
    });
    pwd.value = { oldPassword: '', newPassword: '', confirm: '' };
    notify.ok('密码已修改，下次登录用新密码');
  } catch (e: any) {
    notify.err(e?.message ?? '修改失败');
  } finally {
    saving.value = false;
  }
}

async function saveSite() {
  if (saving.value) return;
  saving.value = true;
  try {
    await api.put('/site', site.value);
    notify.ok('站点信息已保存');
  } catch (e: any) {
    notify.err(e?.message ?? '保存失败');
  } finally {
    saving.value = false;
  }
}

async function claimSite() {
  if (claiming.value) return;
  claiming.value = true;
  try {
    await api.post('/site/claim');
    const { site: s } = await api.get<{ site: typeof site.value }>('/site');
    site.value = { ...s };
    notify.ok('认领成功，你现在是站点所有者了');
  } catch (e: any) {
    notify.err(e?.message ?? '认领失败');
  } finally {
    claiming.value = false;
  }
}

async function cleanup() {
  try {
    const res = await api.post<{ removed: number; freed: number }>('/maintenance/cleanup');
    const mb = (res.freed / 1024 / 1024).toFixed(1);
    notify.ok(`清理了 ${res.removed} 个文件，释放 ${mb} MB`);
  } catch (e: any) {
    notify.err(e?.message ?? '清理失败');
  }
}

async function deleteAccount() {
  if (deleting.value) return;
  if (!deletePwd.value) {
    notify.err('请输入密码确认');
    return;
  }
  if (!confirm('注销后你的文章、好友关系、聊天记录都会被永久删除，确定继续吗？')) return;

  deleting.value = true;
  try {
    await api.post('/auth/delete-account', { password: deletePwd.value });
    auth.user = null;
    router.replace('/');
  } catch (e: any) {
    notify.err(e?.message ?? '注销失败');
  } finally {
    deleting.value = false;
  }
}

function logout() {
  void auth.logout();
  router.replace('/');
}

onMounted(async () => {
  // 每次进设置都拉一次，保证邮箱验证状态是最新的
  await auth.fetchMe();
  if (auth.user) {
    profile.value = {
      displayName: auth.user.displayName ?? '',
      username: auth.user.username,
      bio: auth.user.bio ?? '',
      avatar: auth.user.avatar ?? '',
      socials: auth.user.socials ?? [],
    };
  }
  try {
    const { site: s } = await api.get<{ site: typeof site.value }>('/site');
    site.value = { ...s };
  } catch {
    /* ignore */
  }
});
</script>

<template>
  <div class="page settings-page">
    <header class="head">
      <router-link to="/dashboard" class="back">← 工作台</router-link>
      <h1>设置</h1>
    </header>

    <div class="card panel">
      <div class="tabs">
        <button :class="{ on: tab === 'profile' }" @click="tab = 'profile'">个人资料</button>
        <button :class="{ on: tab === 'security' }" @click="tab = 'security'">账号安全</button>
        <button v-if="canManageSite" :class="{ on: tab === 'site' }" @click="tab = 'site'">站点信息</button>
      </div>

      <!-- 个人资料 -->
      <section v-if="tab === 'profile'" class="body">
        <div class="avatar-row">
          <Avatar :name="profile.displayName || profile.username" :src="profile.avatar" :size="72" />
          <div class="avatar-actions">
            <button class="pill ghost mini" @click="avatarInput?.click()">
              <Icon name="image" :size="12" /> 上传头像
            </button>
            <button v-if="profile.avatar" class="pill ghost mini" @click="profile.avatar = ''">
              移除
            </button>
            <span class="tiny">建议正方形，会自动裁到 320px</span>
          </div>
          <input ref="avatarInput" type="file" accept="image/*" hidden @change="onAvatar" />
        </div>

        <label class="row">
          <span>昵称</span>
          <input v-model="profile.displayName" maxlength="24" placeholder="显示在文章和好友列表里的名字" />
        </label>

        <label class="row">
          <span>用户名</span>
          <input
            v-model="profile.username"
            maxlength="60"
            placeholder="11 位手机号或邮箱（登录用）"
          />
          <p class="tiny">
            手机号 / 邮箱只保存在服务端，公开展示时会自动脱敏（如 189****6174）
          </p>
        </label>

        <label class="row">
          <span>简介</span>
          <textarea v-model="profile.bio" rows="3" maxlength="120" placeholder="一句话介绍自己" />
        </label>

        <div class="row">
          <span>社交按钮（最多 {{ MAX_SOCIALS }} 个）</span>
          <div v-for="(s, i) in profile.socials" :key="i" class="social-row">
            <select v-model="s.type" @change="onSocialType(s)">
              <option v-for="o in SOCIAL_OPTIONS" :key="o.value" :value="o.value">
                {{ o.label }}
              </option>
            </select>
            <input v-model="s.label" maxlength="20" placeholder="显示文字" />
            <input v-model="s.url" maxlength="300" placeholder="https://" />
            <button class="row-del" title="删除" @click="profile.socials.splice(i, 1)">
              <Icon name="x" :size="11" />
            </button>
          </div>
          <button v-if="profile.socials.length < MAX_SOCIALS" class="add-row" @click="addSocial">
            <Icon name="plus" :size="12" /> 添加按钮
          </button>
          <p class="tiny">显示在首页的社交按钮；微信可以填二维码图片地址</p>
        </div>

        <div class="actions">
          <button class="pill primary" :disabled="saving" @click="saveProfile">
            {{ saving ? '保存中…' : '保存资料' }}
          </button>
        </div>
      </section>

      <!-- 账号安全 -->
      <section v-else-if="tab === 'security'" class="body">
        <div class="mailbox">
          <div class="mail-head">
            <span>登录邮箱</span>
            <b v-if="auth.user?.emailVerified">{{ auth.user?.email }}</b>
            <span v-else class="mail-muted">未绑定</span>
          </div>
          <p class="mail-desc">
            绑定后可以用邮箱找回密码；没绑定的话，忘记密码就没法自助重置了。
          </p>
          <div class="mail-row">
            <input
              v-model="bindEmail"
              type="email"
              placeholder="you@example.com"
              autocomplete="email"
            />
            <button class="pill ghost mini" :disabled="binding" @click="sendBindMail">
              {{ binding ? '发送中…' : auth.user?.emailVerified ? '更换邮箱' : '发送验证邮件' }}
            </button>
          </div>
          <p class="mail-tip">点邮件里的链接才会生效，链接 24 小时内有效。</p>
        </div>

        <label class="row">
          <span>当前密码</span>
          <input v-model="pwd.oldPassword" type="password" autocomplete="current-password" />
        </label>
        <label class="row">
          <span>新密码</span>
          <input v-model="pwd.newPassword" type="password" autocomplete="new-password" placeholder="至少 8 位，含字母和数字" />
        </label>
        <label class="row">
          <span>确认新密码</span>
          <input v-model="pwd.confirm" type="password" autocomplete="new-password" />
        </label>

        <div class="actions">
          <button class="pill primary" :disabled="saving" @click="changePassword">
            {{ saving ? '提交中…' : '修改密码' }}
          </button>
          <button class="pill ghost" @click="logout">退出登录</button>
        </div>

        <div class="danger-zone">
          <div class="dz-title">注销账号</div>
          <p class="dz-desc">会永久删除你的文章、好友关系和聊天记录，无法恢复。</p>
          <div class="dz-row">
            <input v-model="deletePwd" type="password" placeholder="输入密码确认" />
            <button class="pill ghost mini dz-btn" :disabled="deleting" @click="deleteAccount">
              {{ deleting ? '处理中…' : '注销账号' }}
            </button>
          </div>
        </div>
      </section>

      <!-- 站点信息 -->
      <section v-else class="body">
        <!-- 还没有主人：先认领 -->
        <div v-if="site.ownerId === null" class="claim">
          <div class="claim-title">认领这个站点</div>
          <p class="claim-desc">
            站点目前还没有所有者。认领之后，你可以修改站点名称、备案号、网站图标和首页背景图；
            其他注册用户将看不到这一栏。
          </p>
          <button class="pill primary" :disabled="claiming" @click="claimSite">
            {{ claiming ? '认领中…' : '我是站长，认领站点' }}
          </button>
        </div>

        <template v-else>
        <label class="row">
          <span>站点名称</span>
          <input v-model="site.name" maxlength="30" placeholder="welog" />
        </label>
        <label class="row">
          <span>站点描述</span>
          <textarea v-model="site.description" rows="2" maxlength="120" placeholder="显示在首页大标题下面" />
        </label>
        <label class="row">
          <span>备案号</span>
          <input v-model="site.icp" maxlength="60" placeholder="例如 粤ICP备2026xxxxxx号" />
        </label>
        <label class="row">
          <span>页脚文案</span>
          <input v-model="site.footer" maxlength="80" placeholder="把每天的想法，存在自己的岛上" />
        </label>

        <label class="row">
          <span>关于页面</span>
          <textarea
            v-model="site.about"
            rows="6"
            maxlength="3000"
            placeholder="支持 Markdown；留空就显示默认的『关于』介绍"
          />
        </label>

        <div class="admin-entry">
          <div>
            <b>用户管理</b>
            <p>查看所有注册用户，必要时强制注销。</p>
          </div>
          <button class="pill ghost mini" @click="router.push('/admin')">进入后台</button>
        </div>

        <!-- 网站图标 -->
        <div class="row">
          <span>网站图标（Favicon）</span>
          <div class="favicon-row">
            <div class="favicon-preview" :class="{ empty: !site.favicon }">
              <img v-if="site.favicon" :src="site.favicon" alt="网站图标" />
              <Icon v-else name="image" :size="17" />
            </div>
            <div class="favicon-actions">
              <div class="favicon-btns">
                <button class="pill ghost mini" :disabled="saving" @click="faviconInput?.click()">
                  <Icon name="upload" :size="12" /> {{ site.favicon ? '更换图标' : '上传图标' }}
                </button>
                <button v-if="site.favicon" class="pill ghost mini" @click="clearFavicon">
                  移除
                </button>
              </div>
              <span class="tiny">
                支持 .ico / .png（建议 32×32 或 48×48），其他格式会被拒绝
              </span>
            </div>
          </div>
          <input
            ref="faviconInput"
            type="file"
            accept=".ico,.png,image/x-icon,image/vnd.microsoft.icon,image/png"
            hidden
            @change="onFavicon"
          />
        </div>

        <!-- 背景图 -->
        <div class="row">
          <span>首页背景图</span>
          <div
            class="bg"
            :class="{ empty: !site.background }"
            :style="site.background ? { backgroundImage: `url(${site.background})` } : {}"
            @click="bgInput?.click()"
          >
            <span v-if="!site.background"><Icon name="image" :size="16" /> 点击上传背景图</span>
          </div>
          <div class="bg-actions">
            <button v-if="site.background" class="pill ghost mini" @click="site.background = ''">
              移除背景图
            </button>
            <span class="tiny">建议 1920×1080 以上，会自动压缩</span>
          </div>
          <input ref="bgInput" type="file" accept="image/*" hidden @change="onBackground" />
        </div>

        <div class="actions">
          <button class="pill primary" :disabled="saving" @click="saveSite">
            {{ saving ? '保存中…' : '保存站点信息' }}
          </button>
        </div>

        <div class="cleanup">
          <div>
            <b>存储清理</b>
            <p class="tiny">删除没有被任何文章引用的图片 / 附件（超过 1 小时的才会删）。</p>
          </div>
          <button class="pill ghost mini" @click="cleanup">清理无引用文件</button>
        </div>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.page {
  max-width: 640px;
  margin: 0 auto;
  padding: 40px 20px 80px;
}

.head {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
}

.back {
  font-size: 12px;
  color: #6d8398;
}

.head h1 {
  font-size: 22px;
  letter-spacing: -0.4px;
}

.ok {
  margin-bottom: 10px;
  font-size: 12px;
  color: #4cae94;
}

.err {
  margin-bottom: 10px;
  font-size: 12px;
  color: #d9536a;
}

.panel {
  padding: 20px 22px 24px;
}

.tabs {
  display: flex;
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.55);
  margin-bottom: 20px;
}

.tabs button {
  flex: 1;
  height: 34px;
  border-radius: 10px;
  font-size: 12.5px;
  color: #6b8094;
}

.tabs button.on {
  background: #fff;
  color: var(--ink);
  font-weight: 600;
  box-shadow: 0 6px 14px rgba(90, 130, 170, 0.12);
}

.body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.avatar-row {
  display: flex;
  align-items: center;
  gap: 14px;
  padding-bottom: 6px;
}

.avatar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.avatar-actions .tiny {
  flex-basis: 100%;
}

.row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.row > span {
  font-size: 11px;
  color: #7d93a6;
}

.row input,
.row textarea,
.row select {
  width: 100%;
  min-height: 40px;
  padding: 9px 12px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.95);
  background: rgba(255, 255, 255, 0.8);
  font-size: 12.5px;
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

.actions {
  margin-top: 6px;
  display: flex;
  gap: 10px;
}

.actions .pill {
  height: 40px;
  padding: 0 22px;
  font-size: 13px;
}

/* 社交 */
.social-row {
  display: grid;
  grid-template-columns: 96px 1fr 1.4fr 28px;
  gap: 6px;
  align-items: center;
}

.social-row select,
.social-row input {
  min-height: 36px;
  padding: 6px 9px;
  font-size: 11.5px;
}

.row-del {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  color: #a9bac9;
}

.row-del:hover {
  color: #c94f66;
  background: rgba(255, 255, 255, 0.8);
}

.add-row {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  align-self: flex-start;
  font-size: 11px;
  color: #6b8aa3;
  padding: 4px 2px;
}

.add-row:hover {
  color: var(--accent-d);
}

/* 网站图标 */
.favicon-row {
  display: flex;
  align-items: center;
  gap: 14px;
}

.favicon-preview {
  width: 58px;
  height: 58px;
  flex: none;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #fff;
  border: 1px solid rgba(255, 255, 255, 0.95);
  box-shadow: 0 8px 18px rgba(90, 130, 170, 0.12);
  overflow: hidden;
}

.favicon-preview.empty {
  background: rgba(255, 255, 255, 0.5);
  border: 1px dashed rgba(120, 160, 195, 0.45);
  color: #a9bccb;
}

.favicon-preview img {
  width: 32px;
  height: 32px;
  object-fit: contain;
}

.favicon-actions {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.favicon-btns {
  display: flex;
  gap: 8px;
}

.row .tiny {
  font-size: 10px;
  line-height: 1.5;
  color: #9fb4c5;
}

/* 背景图 */
.bg {
  height: 120px;
  border-radius: 14px;
  background-size: cover;
  background-position: center;
  border: 1px dashed rgba(120, 160, 195, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #93a9ba;
  font-size: 11px;
  cursor: pointer;
}

.bg.empty {
  background: rgba(255, 255, 255, 0.55);
}

.bg span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.bg-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

/* 危险操作 */
.danger-zone {
  margin-top: 10px;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid rgba(201, 79, 102, 0.22);
  background: rgba(255, 240, 243, 0.6);
}

.dz-title {
  font-size: 12px;
  font-weight: 600;
  color: #b8475c;
}

.dz-desc {
  margin-top: 4px;
  font-size: 10.5px;
  color: #a86b76;
  line-height: 1.6;
}

.dz-row {
  margin-top: 10px;
  display: flex;
  gap: 8px;
}

.dz-row input {
  flex: 1;
  height: 36px;
  padding: 0 11px;
  border-radius: 10px;
  border: 1px solid rgba(201, 79, 102, 0.25);
  background: #fff;
  font-size: 12px;
  outline: none;
}

.dz-btn {
  color: #b8475c;
  border-color: rgba(201, 79, 102, 0.3);
  background: #fff;
  flex: none;
}

/* 认领 */
.claim {
  padding: 6px 2px 2px;
}

.claim-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-2);
}

.claim-desc {
  margin: 8px 0 14px;
  font-size: 11.5px;
  line-height: 1.8;
  color: var(--muted);
}

.claim .pill {
  height: 40px;
  padding: 0 22px;
  font-size: 13px;
}

/* 清理 */
.cleanup {
  margin-top: 6px;
  padding-top: 14px;
  border-top: 1px solid rgba(255, 255, 255, 0.7);
  display: flex;
  align-items: center;
  gap: 12px;
}

.cleanup b {
  font-size: 12px;
  font-weight: 600;
}

.cleanup p {
  margin-top: 3px;
  font-size: 10.5px;
  color: #9fb4c5;
}

.cleanup .pill {
  flex: none;
}

/* 登录邮箱 */
.mailbox {
  margin-bottom: 14px;
  padding: 14px 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.85);
}

.mail-head {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 11.5px;
  color: var(--muted);
}

.mail-head b {
  color: var(--ink-2);
  font-weight: 600;
}

.mail-muted {
  font-size: 11px;
  color: #d08a3e;
}

.mail-desc {
  margin-top: 6px;
  font-size: 10.5px;
  line-height: 1.7;
  color: var(--faint);
}

.mail-row {
  margin-top: 10px;
  display: flex;
  gap: 8px;
}

.mail-row input {
  flex: 1;
  min-width: 0;
  height: 36px;
  padding: 0 11px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.9);
  background: rgba(255, 255, 255, 0.8);
  font-size: 12px;
  outline: none;
}

.mail-row .pill {
  flex: none;
}

.mail-tip {
  margin-top: 6px;
  font-size: 10px;
  color: var(--faint);
}

/* 站长：用户管理入口 */
.admin-entry {
  margin-top: 16px;
  padding: 14px 16px;
  border-radius: 14px;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.85);
  display: flex;
  align-items: center;
  gap: 12px;
}

.admin-entry b {
  font-size: 12px;
  font-weight: 600;
}

.admin-entry p {
  margin-top: 4px;
  font-size: 10.5px;
  color: var(--faint);
}

.admin-entry .pill {
  margin-left: auto;
  flex: none;
}
</style>
