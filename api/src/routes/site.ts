import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';
import { currentUserId } from '../auth.js';
import { parseSocials } from '../socials.js';

function ownerId(): number | null {
  const row = db.prepare('SELECT owner_id AS ownerId FROM site WHERE id = 1').get() as any;
  return row?.ownerId ?? null;
}

export function isSiteOwner(uid: number | null): boolean {
  return !!uid && ownerId() === uid;
}

/**
 * 站点信息：公开可读；编辑权属于「站点所有者」。
 * 站点一开始没有主人，第一个在设置里点「认领站点」的账号成为所有者。
 * 社交按钮已经是用户级的数据了，这里只是顺手把站长的社交按钮带出来给首页用。
 */
export async function siteRoutes(app: FastifyInstance) {
  app.get('/api/site', async (req) => {
    const uid = currentUserId(req);
    const row = db
      .prepare(
        'SELECT name, description, icp, footer, about, socials, background, favicon, owner_id AS ownerId FROM site WHERE id = 1'
      )
      .get() as any;
    const owner = row?.ownerId ?? null;

    // 社交按钮是用户级数据：首页只展示站长的，其他用户的只在自己的资料/名片里出现
    let socials: ReturnType<typeof parseSocials> = [];
    if (owner) {
      const u = db.prepare('SELECT socials FROM users WHERE id = ?').get(owner) as any;
      socials = parseSocials(u?.socials);
    }

    return {
      site: {
        name: row?.name ?? 'welog',
        description: row?.description ?? '把想法写下来，和同好聊一聊',
        icp: row?.icp ?? '',
        footer: row?.footer ?? '',
        about: row?.about ?? '',
        socials,
        background: row?.background ?? '',
        favicon: row?.favicon ?? '',
        ownerId: owner,
        canManage: !!uid && (owner === null || owner === uid),
      },
    };
  });

  /* 浏览器直接敲 /favicon.ico 时也能拿到图标 */
  app.get('/favicon.ico', async (_req, reply) => {
    const row = db.prepare('SELECT favicon FROM site WHERE id = 1').get() as any;
    const icon = String(row?.favicon ?? '');
    if (!icon) return reply.code(204).send();
    return reply.redirect(icon);
  });

  /* 认领站点（只有还没有主人时有效） */
  app.post('/api/site/claim', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const info = db.prepare('UPDATE site SET owner_id = ? WHERE id = 1 AND owner_id IS NULL').run(uid);
    if (!info.changes) return reply.code(409).send({ error: '站点已经被认领了' });
    return { ok: true };
  });

  app.put('/api/site', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const owner = ownerId();
    if (owner === null) return reply.code(403).send({ error: '请先认领站点' });
    if (owner !== uid) return reply.code(403).send({ error: '只有站点所有者可以修改' });

    const body = (req.body ?? {}) as any;

    if (body.favicon !== undefined) {
      const icon = String(body.favicon || '');
      // 只接受我们自己上传目录里的 .ico / .png
      if (icon && !/^\/uploads\/[A-Za-z0-9._-]+\.(ico|png)$/.test(icon)) {
        return reply.code(400).send({ error: 'Favicon 只支持 .ico 或 .png 文件' });
      }
    }

    db.prepare(
      `UPDATE site SET
         name        = COALESCE(?, name),
         description = COALESCE(?, description),
         icp         = COALESCE(?, icp),
         footer      = COALESCE(?, footer),
         about       = COALESCE(?, about),
         background  = COALESCE(?, background),
         favicon     = COALESCE(?, favicon),
         updated_at  = datetime('now')
       WHERE id = 1`
    ).run(
      body.name ?? null,
      body.description ?? null,
      body.icp ?? null,
      body.footer ?? null,
      body.about === undefined ? null : String(body.about || ''),
      body.background === undefined ? null : String(body.background || ''),
      body.favicon === undefined ? null : String(body.favicon || '')
    );

    return { ok: true };
  });
}
