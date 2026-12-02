import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { currentUserId } from '../auth.js';

/** 每个用户最多传这么多首，加上内置的三首已经够听了 */
export const MAX_SONGS = 20;

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');

const AUDIO_URL_RE = /^\/uploads\/[A-Za-z0-9._-]+\.(mp3|m4a|ogg|wav|flac)$/i;

export async function songRoutes(app: FastifyInstance) {
  app.get('/api/songs', async (req) => {
    const q = req.query as { userId?: string };
    const uid = currentUserId(req);
    const target = Number(q.userId) || uid || 0;
    if (!target) return { userId: 0, canUpload: false, max: MAX_SONGS, songs: [] };

    const rows = db
      .prepare(
        `SELECT id, title, url, size, created_at AS createdAt
         FROM songs WHERE user_id = ? ORDER BY id ASC`
      )
      .all(target) as any[];

    return {
      userId: target,
      canUpload: !!uid && uid === target,
      max: MAX_SONGS,
      songs: rows.map((r) => ({
        id: r.id,
        title: r.title,
        url: r.url,
        size: r.size ?? 0,
        createdAt: r.createdAt,
      })),
    };
  });

  app.post('/api/songs', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const body = (req.body ?? {}) as { url?: string; title?: string; size?: number };
    const url = String(body.url ?? '').trim();
    if (!AUDIO_URL_RE.test(url)) {
      return reply
        .code(400)
        .send({ error: '只接受 mp3 / m4a / ogg / wav / flac 音频，请先通过上传接口传文件' });
    }
    if (!fs.existsSync(path.join(UPLOAD_DIR, path.basename(url)))) {
      return reply.code(400).send({ error: '音频文件不存在，请重新上传' });
    }

    const count = (db.prepare('SELECT COUNT(*) AS n FROM songs WHERE user_id = ?').get(uid) as any)
      .n as number;
    if (count >= MAX_SONGS) {
      return reply.code(409).send({ error: `最多上传 ${MAX_SONGS} 首歌` });
    }

    const title = String(body.title ?? '').trim().slice(0, 60) || '未命名';
    const info = db
      .prepare('INSERT INTO songs (user_id, title, url, size) VALUES (?, ?, ?, ?)')
      .run(uid, title, url, Number(body.size) || null);

    return {
      id: Number(info.lastInsertRowid),
      title,
      url,
      size: Number(body.size) || 0,
    };
  });

  app.delete('/api/songs/:id', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const id = Number((req.params as any).id);
    const row = db.prepare('SELECT user_id FROM songs WHERE id = ?').get(id) as any;
    if (!row) return reply.code(404).send({ error: '歌曲不存在' });
    if (row.user_id !== uid) return reply.code(403).send({ error: '只能删除自己上传的歌' });

    db.prepare('DELETE FROM songs WHERE id = ?').run(id);
    return { ok: true };
  });
}
