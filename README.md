# welog

一个很小的个人网站：**写博客 + 加好友 + 即时聊天**。
浅蓝玻璃拟态界面，两栏是「访客首页」，登录后是「工作台」。

```
welog/
├─ api/                 Node 22 + Fastify + SQLite + WebSocket
├─ web/                 Vue 3 + Vite + TypeScript
├─ Caddyfile            反向代理 + 自动 HTTPS
├─ docker-compose.yml   两个容器：web(caddy) / api
└─ docs/架构与数据流.md
```

## 本地开发

### 需要装什么

只装 **Node.js 22 或更高版本**（自带 npm）就够了，**不需要**：

- ❌ Docker（那是部署时才用）
- ❌ MySQL / PostgreSQL（数据库就是 Node 内置的 SQLite，一个文件）
- ❌ Python / VS Build Tools（项目里没有需要编译的原生模块）
- ❌ Redis

想确认版本：

```bash
node -v    # 需要 v22.x 或更高，v24 也可以
npm -v
```

推荐用和服务器一致的 **Node 22 LTS**；用 24 也能跑，只是行为可能和线上略有差异。

### 启动（两个终端）

```bash
# 终端 1：后端（默认 :8080，第一次启动会自动建库 api/data/welog.db）
cd api
npm install
npm run dev
npm run seed     # 可选：写入演示账号 welog / welog123456 和三篇文章

# 终端 2：前端（:5173，已把 /api 和 /ws 代理到 8080）
cd web
npm install
npm run dev
```

Windows 也可以直接双击根目录的 **`dev.cmd`**，会一次开两个窗口。

打开 http://localhost:5173 。

### 第一次使用：认领站点

注册第一个账号后，进「设置 → 站点信息」，会看到「认领这个站点」。

点一下，你就成为**站点所有者**：

- 只有所有者能改站点名称、备案号、社交按钮、首页背景图
- 只有所有者能清理无引用的上传文件
- 其他注册用户看不到这一栏（他们是站点的访客/好友）

如果站点已经有主人了，这个按钮不会出现。

### 常见问题

| 现象 | 原因 | 解决 |
| --- | --- | --- |
| 注册/登录提示「后端服务没有响应」或 500 | 只起了前端，**api 没启动**（Vite 代理连不上 8080 会返回 500） | 另开一个终端 `cd api && npm run dev` |
| 接口都是 401 | cookie 没带上（比如直接访问 8080 而不是 5173） | 统一从 http://localhost:5173 访问 |
| 提示「用户名需为 2-20 位…」 | 用户名里带了 `@` `.` 或空格 | 用中文/字母/数字/下划线，2–20 位 |
| `EADDRINUSE :8080` | 8080 被别的程序占了 | `netstat -ano | findstr :8080` 找到并结束，或改 `PORT` |
| 页面空白 | 浏览器缓存了旧构建 | `Ctrl+F5` 强刷 |

### 怎么同时测两个用户聊天

登录态存在 **cookie** 里，而 cookie **按域名隔离、不区分端口**。
所以同一个浏览器（哪怕是 5173 和 5174 两个端口）永远只有一份登录态——这是设计如此，不是 bug。

测双人聊天需要两个互不共享 cookie 的会话，任选一种：

1. **无痕窗口（最省事）**：普通窗口登 A，`Ctrl+Shift+N` 无痕窗口登 B
2. **两个浏览器**：Chrome 登 A，Edge 登 B
3. **两个 Chrome 用户**：右上角头像 → 添加 → 各自登录
4. **换域名不换端口**：`http://localhost:5173` 登 A，`http://127.0.0.1:5173` 登 B
   （cookie 是 host-only 的，这两个地址算两个站点）

然后：

1. B 在「好友」页搜 A 的用户名 → 加好友
2. A 在「好友」页看到申请 → 接受
3. 两边回到工作台，在「最近消息」里点对方就能聊；A 发消息时 B 那边会通过 WebSocket 实时弹出

## 部署（Docker + Caddy 自动 HTTPS）

目标环境：Debian 12/13、1 核 1G 以上、已装 Docker 24+ 和 compose 插件；域名已经解析到这台机器。

### 0. 前置检查

```bash
# 域名是否解析到服务器（应该输出 39.108.99.190）
dig +short swanbylei.online
# 想要 www 也能访问的话，再加一条 www 的 A 记录；
# 如果不用 www，把 Caddyfile 最后那个 www 块删掉，避免 Caddy 一直去申请 www 的证书
dig +short www.swanbylei.online

# Docker / compose 版本
docker --version
docker compose version

# 80 / 443 不能被系统里的 nginx / apache 占着
systemctl disable --now nginx 2>/dev/null || true
ss -lntp | grep -E ':80|:443'

# 没装 Docker 的话（Debian）
curl -fsSL https://get.docker.com | sh
```

云服务器安全组要放行 **22、80、443**（80 必须能从公网访问，Let's Encrypt 验证要用）。

### 1. 上传代码

**Windows（推荐）**：用 WinSCP 把整个 `welog` 文件夹拖到 `/opt/welog`，上传时排除
`node_modules`、`dist`、`data`、`.env`。

或者用 PowerShell 打包再传（Windows 10+ 自带 tar / scp）：

```powershell
$src   = 'E:\Words\Dsh\Project1\welog'
$stage = "$env:TEMP\welog-deploy"
Remove-Item $stage -Recurse -Force -ErrorAction SilentlyContinue
robocopy $src $stage /E /XD node_modules dist data .git /XF .env *.db *.db-wal *.db-shm | Out-Null
tar -czf "$env:TEMP\welog.tar.gz" -C $stage .
scp "$env:TEMP\welog.tar.gz" root@39.108.99.190:/opt/
```

```bash
# 服务器上
rm -rf /opt/welog && mkdir -p /opt/welog
tar xzf /opt/welog.tar.gz -C /opt/welog
```

**Linux / macOS / WSL** 也可以直接 rsync：

```bash
rsync -avz --delete \
  --exclude node_modules --exclude dist --exclude data --exclude .env \
  ./ root@39.108.99.190:/opt/welog/
```

服务器上确认这几个文件都在：

```bash
cd /opt/welog
ls    # docker-compose.yml  Caddyfile  api/  web/  .env.example
```

### 2. 配置 .env

```bash
cd /opt/welog
cp .env.example .env
chmod 600 .env

# 生成一个随机 JWT_SECRET 写进去
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" .env

# 再把 DOMAIN / ACME_EMAIL 改成自己的
nano .env
```

- `JWT_SECRET`：不设置 api 会**直接拒绝启动**；改掉之后所有人需要重新登录
- `ACME_EMAIL`：证书到期 / 出问题时的通知邮箱
- 不要设置 `CAPTCHA_DEBUG`

### 3. 构建并启动

```bash
# 小内存服务器建议一个个构建，避免两个 node 构建同时跑把内存撑爆
docker compose build api
docker compose build web

docker compose up -d
docker compose ps             # api 应该是 healthy，web 是 running
```

### 4. 验证

```bash
# 首次启动 Caddy 会申请证书，约 10-30 秒
docker compose logs -f web    # 看到 certificate obtained 就成功

curl -I https://swanbylei.online
curl https://swanbylei.online/api/health
```

浏览器打开 `https://swanbylei.online` → 注册（手机号或邮箱 + 8 位含字母数字的密码）→
登录 → 设置 → 站点信息 → **认领站点** → 填站点名、备案号、上传图标。

### 5. 证书

Caddy 自动申请 / 续期，证书在 `caddy-data` 卷里。别手动删卷，否则会重新申请（Let's Encrypt 有频率限制）。

### 6. 更新代码

改完代码重新传一遍，然后：

```bash
cd /opt/welog
docker compose build api
docker compose build web
docker compose up -d
```

数据库结构有自动迁移（启动时 `ALTER TABLE` / `CREATE TABLE IF NOT EXISTS`），不用手动迁移。
`.env`、`welog-data` 卷都不会被动到。

### 6.5 把本地测试数据搬上去（可选）

想保留本地注册的账号、文章、照片、积分，可以把数据库和上传目录一起搬过去：

```bash
# 本地先把 dev server 停掉（保证 SQLite 一致），然后把 data 目录传上去
scp -r E:\Words\Dsh\Project1\welog\api\data root@39.108.99.190:/opt/
```

```bash
# 服务器上
cd /opt
docker compose stop api
docker run --rm \
  -v welog_welog-data:/data \
  -v /opt:/src \
  alpine sh -c "cp /src/data/welog.db /data/welog.db && rm -rf /data/uploads && cp -r /src/data/uploads /data/uploads && chown -R 1000:1000 /data"
docker compose start api
```

> 容器里 api 用 `node` 用户（uid 1000）跑，所以要把 `/data` 的属主改回 1000。
> 不搬数据的话就跳过这步，部署后重新注册、认领站点即可。

### 7. 备份 / 恢复

```bash
# 备份（先停 api 保证 SQLite 一致）
docker compose stop api
docker run --rm -v welog_welog-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/welog-$(date +%F).tar.gz -C /data .
docker compose start api

# 恢复（会覆盖当前数据，慎用）
docker compose stop api
docker run --rm -v welog_welog-data:/data -v "$PWD":/backup alpine \
  sh -c "cd /data && rm -rf ./* && tar xzf /backup/welog-2026-12-02.tar.gz"
docker compose start api
```

> volume 名字以 `docker volume ls` 为准，默认是 `welog_welog-data`（compose 项目名 + 卷名）。

### 8. 常见问题

| 现象 | 排查 |
| --- | --- |
| 证书申请失败 | 域名没解析 / 80 端口被占用 / 安全组没放行；`docker compose logs web` |
| api 起不来 | `docker compose logs api`，多半是 `.env` 里没设置 `JWT_SECRET` |
| 打开是 502 | api 没 healthy：`docker compose ps`，再 `docker compose restart api` |
| 上传图片 404 / 502 | `/uploads/*` 反代到 api，确认 api 容器在跑、`/data/uploads` 有写权限 |
| 登录后立刻掉线 | 浏览器把 Cookie 当成不安全：确认访问的是 `https://` 而不是 http |
| 想清空重来 | `docker compose down -v`（**会连数据库一起删**） |

## 常用命令

```bash
docker compose ps                  # 状态
docker compose logs -f api         # 后端日志
docker compose up -d --build       # 改代码后重建
docker compose restart api         # 只重启后端

# 备份（SQLite 单文件）
docker compose exec api sh -c "cp /data/welog.db /data/backup-$(date +%F).db"
docker compose cp api:/data/welog.db ./welog-$(date +%F).db

# 恢复
docker compose cp ./welog.db api:/data/welog.db && docker compose restart api
```

## 数据

- 数据库：`/data/welog.db`（Docker volume `welog-data`），WAL 模式
- 上传文件（图片 / 音乐 / 附件 / 图标）：`/data/uploads`，和数据库在同一个卷里，备份时一起打包
- 备份：见上面「部署 - 7. 备份 / 恢复」，建议先 `docker compose stop api` 再拷，保证 SQLite 一致
- 删除所有数据：`docker compose down -v`（**数据库和上传文件一起删**）

## 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/register` | 注册（11 位手机号 + 邮箱验证码 + 图形验证码） |
| POST | `/api/auth/email-code` | 注册前发送邮箱验证码（同邮箱 60 秒一次，10 分钟有效） |
| POST | `/api/auth/login` | 登录（需验证码，同 IP 限流） |
| GET | `/api/auth/captcha` | 取图形验证码（返回 `{id, svg}`） |
| POST | `/api/auth/logout` | 退出 |
| GET | `/api/auth/me` | 当前用户 |
| PATCH | `/api/auth/me` | 改昵称 / 用户名 / 简介 / 头像 / 社交按钮 |
| POST | `/api/auth/password` | 修改密码 |
| POST | `/api/auth/forgot` | 忘记密码：发重置邮件（需验证码，不暴露邮箱是否存在） |
| POST | `/api/auth/reset` | 用邮件里的一次性 token 重置密码（30 分钟有效） |
| POST | `/api/me/email` | 绑定 / 更换邮箱：发验证邮件 |
| GET | `/api/auth/verify-email?token=` | 点邮件里的链接完成邮箱绑定 |
| POST | `/api/auth/delete-account` | 注销账号（连带删文章/好友/聊天） |
| POST | `/api/maintenance/cleanup` | 清理无引用的上传文件（仅所有者） |
| GET | `/api/site` | 站点信息（名称/描述/备案号/页脚/图标/站长社交按钮） |
| PUT | `/api/site` | 修改站点信息（仅站点所有者） |
| POST | `/api/site/claim` | 认领站点（第一个认领的人成为所有者） |
| GET | `/favicon.ico` | 跳到站长上传的图标 |
| GET | `/api/posts` | 文章列表（`limit` `offset` `author` `category` `q` 标题搜索 `tag` 标签筛选） |
| GET | `/api/posts/tags` | 全部公开文章用过的标签 + 文章数 |
| GET | `/api/posts/mine` | 我自己的文章（`status=draft` 草稿箱用） |
| GET | `/api/posts/:id` | 文章详情 |
| POST | `/api/posts` | 新建（登录） |
| PUT | `/api/posts/:id` | 修改（作者） |
| DELETE | `/api/posts/:id` | 删除（作者） |
| POST | `/api/posts/:id/like` | 点赞开关 |
| POST | `/api/uploads` | 上传图片（封面上传 / 正文插图） |
| POST | `/api/uploads/icon` | 上传网站图标（只收真 .ico，校验文件头） |
| POST | `/api/uploads/audio` | 上传歌曲（MP3 / M4A / OGG / WAV / FLAC，≤10MB） |
| POST | `/api/files` | 上传附件（任意类型，≤10MB） |
| GET | `/uploads/:name` | 读取文件，`?download=原名` 强制下载 |
| GET | `/api/friends` | 好友列表 + 在线状态 |
| GET | `/api/friends/requests` | 收到的好友申请 |
| POST | `/api/friends/request` | 发起申请 |
| POST | `/api/friends/accept` | 接受申请 |
| DELETE | `/api/friends/:id` | 删除好友 / 忽略申请 |
| GET | `/api/users/search?q=` | 搜用户 |
| GET | `/api/users/:id` | 用户名片（资料 / 社交按钮 / 文章、获赞、好友数） |
| GET | `/api/online` | 当前在线用户（首页社区头像球用） |
| GET | `/api/conversations` | 会话列表 + 未读数 |
| GET | `/api/messages/:peerId` | 聊天记录（并标记已读） |
| POST | `/api/messages` | 发消息（仅好友） |
| GET | `/api/stats` | 站点统计 |
| GET | `/api/photos` | 某个用户的照片墙（`userId`，默认自己） |
| POST | `/api/photos` | 贴一张照片（先调 `/api/uploads`，每人最多 15 张） |
| PATCH | `/api/photos/:id` | 拖动位置 / 旋转 / 叠放层级 / 写备注 |
| DELETE | `/api/photos/:id` | 删除自己的照片 |
| GET | `/api/songs` | 某个用户上传的歌（`userId`，默认自己） |
| POST | `/api/songs` | 把上传好的音频加进播放列表（每人最多 20 首） |
| DELETE | `/api/songs/:id` | 删除自己上传的歌 |
| GET | `/api/checkin` | 签到状态（今日是否已签、总天数、积分、签到日期） |
| POST | `/api/checkin` | 今日签到，+10 积分 |
| GET | `/api/shop` | 积分商店商品 + 已拥有状态 |
| POST | `/api/shop/redeem` | 兑换商品（扣积分、落效果） |
| GET | `/api/weather` | 天气代理（`lat`/`lon` 可选，默认厦门；10 分钟缓存） |
| GET | `/api/health` | 健康检查 |
| GET | `/api/admin/users` | 站长后台：所有注册用户（脱敏） |
| DELETE | `/api/admin/users/:id` | 站长后台：强制注销用户（连带内容） |
| WS | `/ws` | 实时消息 / 在线状态 |

## 编辑器能力

- Markdown 工具条：撤销/重做、H1–H3、加粗/斜体/删除线/行内代码、引用、三种列表、分割线、代码块
- **图片**：截图后直接 `Ctrl + V` 粘贴上传；本地图片走工具栏按钮。上传前在浏览器里压缩成 WebP（长边 1600，质量 0.82）
- **封面**：独立字段，展示在文章页右侧卡片，不插入正文；同时生成 480px 缩略图给列表用
- **附件**：拖拽或点击上传，随文章保存，详情页可下载
- 文章设置：Slug、摘要、标签、分类、发布日期、隐藏
- 草稿箱：`/drafts`，支持编辑 / 发布 / 删除
- **照片墙**：每人一面独立的墙。工作台右栏是缩略墙（**15 张全显示、可以直接在卡片里拖动摆位**），点照片进完整页面（`/photos`）：拍立得散落、可拖动、自动叠放；点开看大图并写备注；编辑模式里增删，最多 15 张
- **明暗主题**：导航卡右上角的太阳/月亮图标切换，偏好记在 localStorage

## 注册与账号

- **注册只支持 11 位手机号**（`1[3-9]xxxxxxxxx`）；注册时还要填一个邮箱并完成**邮箱验证码**校验，验证通过后邮箱直接成为「已验证邮箱」，可以用于找回密码
- 邮箱验证码 6 位、10 分钟有效、最多试 5 次，同一邮箱 60 秒只能发一次，发信前会检查邮箱是否已被绑定
- 早期用邮箱当用户名的老账号**仍然可以正常登录**，登录框也不限制格式；改用户名时仍允许手机号或邮箱（照顾老数据）
- 密码至少 **8 位**，且必须同时包含**字母和数字**；注册、改密码都按这条走
- 密码只存 bcrypt 哈希，登录状态是 HttpOnly Cookie
- **单会话**：token 里带 session id，同一账号在新设备登录会覆盖 session id，旧设备的请求立刻 401、WebSocket 被 4001 关闭，页面提示「你的账号已在其他设备登录，已被挤下线」；退出登录会把 session 清空，旧 token 立即失效
- **公开脱敏**：手机号 / 邮箱用户名在好友列表、名片、文章作者等公开接口里返回的是 `189****6174` / `a***@example.com` 这种脱敏形式，只有自己在设置里能看到完整值

## 邮箱验证与找回密码

- 账号在「设置 → 账号安全」里绑定邮箱；**点邮件里的链接才生效**（链接 24 小时有效）。用户名里填的邮箱不算已验证
- 忘记密码：登录页「忘记密码？」→ 填绑定的邮箱 + 图形验证码 → 收邮件 → **30 分钟内**设置新密码
- 重置成功后清空该账号的 session，所有设备都要用新密码重新登录；重置链接**一次性**，用过/过期立即失效
- 忘记密码接口无论邮箱存不存在都返回同样结果（防探测账号），同 IP 每小时 5 次、同一邮箱 1 分钟最多 1 封
- 发信走阿里云邮件推送（SMTP），配置见 `.env.example` 的 `SMTP_*`；**没配置 SMTP 时本地开发会把邮件内容打印到 api 控制台**，可以直接复制链接调试
- 服务器出站 25 端口被封，必须用 **465（SSL）**
- 发信域名需要验证 DKIM / SPF / DMARC 并加 MX 记录，否则容易进垃圾箱（阿里云邮件推送控制台会给出具体记录值）

## 站长后台与站点定制

- **用户管理**（`/admin`）：站点所有者在「设置 → 站点信息」里进入，能看到所有注册用户、文章/好友数、注册时间，并强制注销违规账号（连带删除文章、好友、聊天、照片、歌）
- **关于页面**：「设置 → 站点信息 → 关于页面」支持 Markdown，保存后 `/about` 直接渲染；留空则显示默认介绍
- **文章搜索**：「全部文章」顶部可以按标题模糊搜索，也可以点标签筛选，两个条件能叠加
- **导出 Markdown**：文章页右上角「导出 MD」，可选两种：
  - **MD + 图片（zip）**：正文图片一起打包进 `images/`，md 里改成相对路径，离线打开也能看
  - **MD（图片用在线链接）**：只导出 md，图片地址改写成 `https://swanbylei.online/uploads/...` 绝对地址
  两种都带 front-matter（标题 / 日期 / 分类 / 标签 / Slug），附件转成链接

## 签到与积分商店

- 首页日历**点今天的日期签到**，一天一次、+10 积分；签过的日期带小圆点，重复点会提示今天已签
- 右上角「积分商店」卡片显示总积分 / 签到天数，点开可以兑换：
  - 照片墙 +3 张（60 分，可重复，容量 15 → 18 → …）
  - 头像光环（40 分，头像带一圈光，名片/作者卡都能看到）
  - 称号「夜航员」/「守岛人」（各 50 分，二选一）
- 积分 = 签到次数 ×10 − 已兑换消耗；未登录时日历和商店只显示登录提示
- 积分数据在 `checkins` / `redemptions` 两张表里，兑换效果直接写在 `users`（`photo_bonus`、`avatar_ring`、`title`）

## 站点与个人定制

- **轻提示（Toast）**：保存、上传、发布、删除、兑换、签到这些操作的反馈统一走全局 Toast，固定在视口底部居中、最多同时 3 条，滚到页面哪儿都看得见；失败是红色、成功是绿色
- **Favicon**：站长在「设置 → 站点信息」上传 `.ico` 或 `.png`，服务端校验扩展名 + 文件头（ICO 检查保留位 / 类型 / 图数量，PNG 检查签名 + IHDR），改后缀的假文件一律拒绝；上传后自动写进 `<link rel="icon">`，`/favicon.ico` 也会跳到它，**首页大图标、导航卡图标、登录页图标都会跟着换**
- **天气**：时钟卡会显示实时天气（先尝试浏览器定位，拿不到就用默认坐标），走服务端 `/api/weather` 代理 open-meteo，10 分钟缓存；接口不通时自动隐藏天气，不影响时钟
- **音乐播放器**：Audio 对象放在全局 store 里，**切页面不会停**；工作台左栏是完整播放器，写文章页顶部有一个小的播放/暂停 + 下一首控件。内置三首纯音乐（`web/public/music/`，随站点发布），支持拖进度、上一首 / 下一首；用户还能上传自己的歌（MP3 / M4A / OGG / WAV / FLAC，≤10MB，校验文件头，改后缀的假音频会被拒），每人最多 20 首
- **社交按钮**：每个用户都能在「个人资料」里配置（GitHub、微信、小红书、Instagram、YouTube、抖音、B站、邮箱、RSS、链接，最多 8 个）。**首页只显示站长自己的**，其他人的只在自己资料、文章作者卡、好友名片里出现
- **好友名片**：好友列表里点头像（或「名片」）弹出资料卡：头像、昵称、简介、文章 / 获赞 / 好友数、社交按钮、在线状态，可直接发消息
- **首页社区**：在线用户头像在社区卡里像弹力球一样飘，碰边框和彼此都会弹开；在线名单来自新增的 `/api/online`，登录后任意页面都保持 WebSocket，在线数更准
- **备案号**：全站页脚固定在页面最底部，一条居中的玻璃条：版权、页脚文案、备案号（链到工信部）、关于 / 文章

## 已知待办

- [ ] 评论
- [ ] 文章全文搜索（SQLite FTS5）
- [ ] 删除文章时清理无引用的上传文件
- [ ] 列表用的小尺寸缩略图（现在是同一张压缩图）
