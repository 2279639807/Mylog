import type { FastifyInstance } from 'fastify';
import { db, excerptOf, postSelect } from '../db.js';
import { currentUserId } from '../auth.js';
import { parseSocials } from '../socials.js';
import { maskUsername } from '../users.js';

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return arr.map((t) => String(t).trim()).filter(Boolean).slice(0, 8);
    } catch {
      return raw.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8);
    }
  }
  return [];
}

function normalizeSlug(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return s || null;
}

function parseAttachments(raw: unknown): { name: string; url: string; size: number }[] {
  let arr: any = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .filter(
      (a) =>
        a &&
        typeof a.url === 'string' &&
        // 附件只允许站内上传目录，防止 javascript: 之类的链接
        /^\/uploads\/[A-Za-z0-9._-]+$/.test(a.url)
    )
    .map((a) => ({ name: String(a.name || '文件'), url: String(a.url), size: Number(a.size) || 0 }))
    .slice(0, 20);
}

function mapPost(row: any, opts: { withContent?: boolean } = {}) {
  const post: any = {
    id: row.id,
    title: row.title,
    excerpt: row.excerpt || excerptOf(row.content ?? ''),
    status: row.status,
    slug: row.slug,
    cover: row.cover,
    coverThumb: row.coverThumb,
    tags: parseTags(row.tags),
    category: row.category || '未分类',
    publishedAt: row.publishedAt,
    hidden: !!row.hidden,
    attachments: parseAttachments(row.attachments),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    likes: row.likes,
    author: {
      id: row.authorId,
      username: maskUsername(row.authorName),
      displayName: row.authorDisplayName ?? row.authorName,
      avatar: row.authorAvatar,
      socials: parseSocials(row.authorSocials),
      title: row.authorTitle ?? null,
      avatarRing: !!row.authorAvatarRing,
    },
  };
  if (opts.withContent) post.content = row.content;
  return post;
}

export async function postRoutes(app: FastifyInstance) {
  /* 列表：公开文章；作者本人能看到自己的隐藏文章 */
  app.get('/api/posts', async (req) => {
    const q = req.query as {
      limit?: string;
      offset?: string;
      author?: string;
      category?: string;
      q?: string;
      tag?: string;
    };
    const limit = Math.min(Number(q.limit) || 10, 50);
    const offset = Math.max(Number(q.offset) || 0, 0);
    // 公开列表只放公开文章；隐藏文章只有在「我的文章」里才出现
    const where: string[] = ["p.status = 'published'", 'p.hidden = 0'];
    const params: any[] = [];
    if (q.author) {
      where.push('u.username = ?');
      params.push(q.author);
    }
    if (q.category) {
      where.push('p.category = ?');
      params.push(q.category);
    }
    const keyword = String(q.q ?? '').trim();
    if (keyword) {
      where.push('p.title LIKE ?');
      params.push(`%${keyword}%`);
    }
    const tag = String(q.tag ?? '').trim();
    if (tag) {
      // tags 存的是 JSON 数组，json_valid 兜底防止老数据格式不对时 SQL 报错
      where.push(
        'json_valid(p.tags) AND EXISTS (SELECT 1 FROM json_each(p.tags) WHERE json_each.value = ?)'
      );
      params.push(tag);
    }

    const rows = db
      .prepare(
        `SELECT ${postSelect}
         FROM posts p JOIN users u ON u.id = p.user_id
         WHERE ${where.join(' AND ')}
         ORDER BY COALESCE(p.published_at, p.created_at) DESC, p.id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as any[];

    const total = (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM posts p JOIN users u ON u.id = p.user_id WHERE ${where.join(' AND ')}`
        )
        .get(...params) as any
    ).n;

    return { posts: rows.map((r) => mapPost(r)), total };
  });

  /* 所有公开文章用过的标签 + 数量，给文章页的标签筛选用 */
  app.get('/api/posts/tags', async () => {
    const rows = db
      .prepare(
        `SELECT value AS tag, COUNT(*) AS n
         FROM (SELECT tags FROM posts
               WHERE status = 'published' AND hidden = 0 AND json_valid(tags)) p,
              json_each(p.tags)
         GROUP BY value
         ORDER BY n DESC, value
         LIMIT 60`
      )
      .all() as { tag: string; n: number }[];
    return { tags: rows };
  });

  /* 我自己的文章（草稿箱用）：按更新时间倒序 */
  app.get('/api/posts/mine', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const status = (req.query as any)?.status;
    const rows = db
      .prepare(
        `SELECT ${postSelect}
         FROM posts p JOIN users u ON u.id = p.user_id
         WHERE p.user_id = ? ${status ? 'AND p.status = ?' : ''}
         ORDER BY p.updated_at DESC, p.id DESC
         LIMIT 100`
      )
      .all(...(status ? [uid, status] : [uid])) as any[];

    return { posts: rows.map((r) => mapPost(r)) };
  });

  /* 详情：隐藏文章只有作者能看 */
  app.get('/api/posts/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const row = db
      .prepare(`SELECT ${postSelect} FROM posts p JOIN users u ON u.id = p.user_id WHERE p.id = ?`)
      .get(Number(id)) as any;
    if (!row) return reply.code(404).send({ error: '文章不存在' });

    const uid = currentUserId(req);
    if (row.hidden && row.authorId !== uid) return reply.code(404).send({ error: '文章不存在' });

    const liked = uid
      ? !!db.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?').get(Number(id), uid)
      : false;

    return { post: { ...mapPost(row, { withContent: true }), liked } };
  });

  /* 新建 */
  app.post('/api/posts', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const body = (req.body ?? {}) as any;
    const title = String(body.title ?? '').trim();
    if (!title) return reply.code(400).send({ error: '标题不能为空' });

    const slug = normalizeSlug(body.slug);
    if (slug) {
      const dup = db.prepare('SELECT id FROM posts WHERE slug = ?').get(slug);
      if (dup) return reply.code(409).send({ error: '这个 slug 已经被使用了' });
    }

    const content = String(body.content ?? '');
    const info = db
      .prepare(
        `INSERT INTO posts (user_id, title, content, status, slug, excerpt, cover, cover_thumb, tags, category, published_at, hidden, attachments)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        uid,
        title,
        content,
        body.status === 'draft' ? 'draft' : 'published',
        slug,
        String(body.excerpt ?? '').trim() || excerptOf(content),
        body.cover ? String(body.cover) : null,
        body.coverThumb ? String(body.coverThumb) : null,
        JSON.stringify(parseTags(body.tags)),
        String(body.category ?? '').trim() || '未分类',
        body.publishedAt ? String(body.publishedAt) : null,
        body.hidden ? 1 : 0,
        JSON.stringify(parseAttachments(body.attachments))
      );

    return { id: Number(info.lastInsertRowid) };
  });

  /* 修改 */
  app.put('/api/posts/:id', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const { id } = req.params as { id: string };
    const postId = Number(id);

    const own = db.prepare('SELECT user_id FROM posts WHERE id = ?').get(postId) as any;
    if (!own) return reply.code(404).send({ error: '文章不存在' });
    if (own.user_id !== uid) return reply.code(403).send({ error: '只能修改自己的文章' });

    const body = (req.body ?? {}) as any;
    const slug = body.slug === undefined ? undefined : normalizeSlug(body.slug);
    if (slug) {
      const dup = db.prepare('SELECT id FROM posts WHERE slug = ? AND id != ?').get(slug, postId);
      if (dup) return reply.code(409).send({ error: '这个 slug 已经被使用了' });
    }

    const content = body.content === undefined ? undefined : String(body.content);

    let status: string | null = null;
    if (body.status !== undefined) {
      if (body.status !== 'published' && body.status !== 'draft') {
        return reply.code(400).send({ error: '状态只能是 published 或 draft' });
      }
      status = body.status;
    }

    db.prepare(
      `UPDATE posts SET
         title        = COALESCE(?, title),
         content      = COALESCE(?, content),
         status       = COALESCE(?, status),
         slug         = COALESCE(?, slug),
         excerpt      = COALESCE(?, excerpt),
         cover        = COALESCE(?, cover),
         cover_thumb  = COALESCE(?, cover_thumb),
         tags         = COALESCE(?, tags),
         category     = COALESCE(?, category),
         published_at = COALESCE(?, published_at),
         hidden       = COALESCE(?, hidden),
         attachments  = COALESCE(?, attachments),
         updated_at   = datetime('now')
       WHERE id = ?`
    ).run(
      body.title ?? null,
      content ?? null,
      status,
      slug ?? null,
      body.excerpt ?? null,
      body.cover ?? null,
      body.coverThumb === undefined ? null : body.coverThumb,
      body.tags === undefined ? null : JSON.stringify(parseTags(body.tags)),
      body.category ?? null,
      body.publishedAt ?? null,
      body.hidden === undefined ? null : body.hidden ? 1 : 0,
      body.attachments === undefined ? null : JSON.stringify(parseAttachments(body.attachments)),
      postId
    );

    return { ok: true };
  });

  app.delete('/api/posts/:id', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const { id } = req.params as { id: string };
    const info = db.prepare('DELETE FROM posts WHERE id = ? AND user_id = ?').run(Number(id), uid);
    if (!info.changes) return reply.code(404).send({ error: '文章不存在或无权限' });
    return { ok: true };
  });

  /* 点赞开关 */
  app.post('/api/posts/:id/like', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const postId = Number((req.params as any).id);

    const liked = db.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?').get(postId, uid);
    if (liked) db.prepare('DELETE FROM likes WHERE post_id = ? AND user_id = ?').run(postId, uid);
    else db.prepare('INSERT INTO likes (post_id, user_id) VALUES (?, ?)').run(postId, uid);

    const n = (db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post_id = ?').get(postId) as any).n;
    return { liked: !liked, likes: n };
  });
}
