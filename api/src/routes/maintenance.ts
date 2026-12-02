import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { currentUserId } from '../auth.js';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');

/**
 * 清理没有被任何文章引用的上传文件（封面 / 缩略图 / 附件 / 正文插图）。
 * - 只删上传超过 1 小时的文件，避免误删正在编辑还没保存的图
 * - 只有站点所有者（id=1）能触发
 */
export async function maintenanceRoutes(app: FastifyInstance) {
  app.post('/api/maintenance/cleanup', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const owner = (db.prepare('SELECT owner_id AS o FROM site WHERE id = 1').get() as any)?.o;
    if (owner !== uid) return reply.code(403).send({ error: '只有站点所有者可以清理' });

    if (!fs.existsSync(UPLOAD_DIR)) return { removed: 0, freed: 0 };

    const referenced = new Set<string>();

    // 站点背景图
    const siteRow = db.prepare('SELECT background, favicon FROM site WHERE id = 1').get() as any;
    if (siteRow?.background) referenced.add(path.basename(String(siteRow.background)));

    // 用户头像
    const users = db.prepare('SELECT avatar FROM users WHERE avatar IS NOT NULL').all() as any[];
    for (const u of users) referenced.add(path.basename(String(u.avatar)));

    // 照片墙
    const photos = db.prepare('SELECT url FROM photos').all() as any[];
    for (const p of photos) if (p.url) referenced.add(path.basename(String(p.url)));

    // 音乐播放器上传的歌
    const songs = db.prepare('SELECT url FROM songs').all() as any[];
    for (const s of songs) if (s.url) referenced.add(path.basename(String(s.url)));

    // 网站图标
    if (siteRow?.favicon) referenced.add(path.basename(String(siteRow.favicon)));

    const posts = db.prepare('SELECT cover, cover_thumb, attachments, content FROM posts').all() as any[];
    for (const p of posts) {
      for (const url of [p.cover, p.cover_thumb]) {
        if (url) referenced.add(path.basename(String(url)));
      }
      try {
        const list = JSON.parse(p.attachments || '[]');
        if (Array.isArray(list)) {
          for (const a of list) if (a?.url) referenced.add(path.basename(String(a.url)));
        }
      } catch {
        /* ignore */
      }
      if (p.content) {
        for (const m of String(p.content).matchAll(/\/uploads\/([A-Za-z0-9._-]+)/g)) {
          referenced.add(m[1]);
        }
      }
    }

    const now = Date.now();
    let removed = 0;
    let freed = 0;

    for (const name of fs.readdirSync(UPLOAD_DIR)) {
      if (referenced.has(name)) continue;
      const file = path.join(UPLOAD_DIR, name);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(file);
      } catch {
        continue;
      }
      if (!stat.isFile()) continue;
      if (now - stat.mtimeMs < 60 * 60 * 1000) continue;

      try {
        fs.unlinkSync(file);
        removed += 1;
        freed += stat.size;
      } catch {
        /* 跳过删不掉的 */
      }
    }

    return { removed, freed };
  });
}
