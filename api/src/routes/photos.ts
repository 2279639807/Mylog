import type { FastifyInstance } from 'fastify';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { currentUserId } from '../auth.js';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');

/**
 * 照片墙：每个用户一面自己的墙。
 * - GET 公开读取（?userId= / 默认当前登录用户）
 * - POST / PATCH / DELETE 只能操作自己的墙
 * - 每人最多 15 张
 */
export const MAX_PHOTOS = 15;

/**
 * 新照片的默认落点：先铺一张候选网格，每张新照片挑「离已有照片最远」的点，
 * 这样不管贴几张都会自然铺开，不会全挤在左上角。
 */
const CANDIDATES: { x: number; y: number }[] = [];
for (let cx = 0; cx < 7; cx++) {
  for (let cy = 0; cy < 4; cy++) {
    CANDIDATES.push({ x: 2 + (cx * 76) / 6, y: 2 + (cy * 56) / 3 });
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** 稳定的小抖动，让落点别太像网格 */
const rand = (seed: number) => {
  const s = Math.sin(seed * 12.9898) * 43758.5453;
  return s - Math.floor(s);
};

function withJitter(c: { x: number; y: number }, index: number) {
  return {
    x: clamp(c.x + (rand(index + 1) - 0.5) * 7, 0, 78),
    y: clamp(c.y + (rand(index + 5) - 0.5) * 6, 0, 58),
    rotate: Math.round(-6 + rand(index + 9) * 12),
  };
}

function slotFor(index: number, existing: { x: number; y: number }[] = []) {
  if (!existing.length) {
    const first = CANDIDATES.find((c) => c.x > 20 && c.y > 15) ?? CANDIDATES[0];
    return withJitter(first, index);
  }
  let best = CANDIDATES[0];
  let bestGap = -1;
  for (const c of CANDIDATES) {
    let min = Infinity;
    for (const e of existing) {
      const d = (c.x - e.x) ** 2 + (c.y - e.y) ** 2 * 1.5;
      if (d < min) min = d;
    }
    if (min > bestGap) {
      bestGap = min;
      best = c;
    }
  }
  return withJitter(best, index);
}

function shape(row: any, index: number) {
  const fallback = slotFor(index);
  const x = typeof row.x === 'number' ? row.x : fallback.x;
  const y = typeof row.y === 'number' ? row.y : fallback.y;
  const rotate = typeof row.rotate === 'number' ? row.rotate : fallback.rotate;
  return {
    id: row.id,
    url: row.url,
    x: Math.round(x * 100) / 100,
    y: Math.round(y * 100) / 100,
    rotate: Math.round(rotate * 100) / 100,
    z: row.z ?? row.id,
    note: row.note ?? '',
    noteAt: row.noteAt ?? null,
    createdAt: row.createdAt,
  };
}

function num(v: unknown, lo: number, hi: number): number | undefined {
  const n = Number(v);
  if (!Number.isFinite(n)) return undefined;
  return clamp(n, lo, hi);
}

/** 基础 15 张，商店买的「照片墙 +3 张」会叠加 */
function maxFor(userId: number): number {
  if (!userId) return MAX_PHOTOS;
  const row = db.prepare('SELECT photo_bonus AS b FROM users WHERE id = ?').get(userId) as any;
  return MAX_PHOTOS + (row?.b ?? 0);
}

export async function photoRoutes(app: FastifyInstance) {
  app.get('/api/photos', async (req) => {
    const q = req.query as { userId?: string; limit?: string };
    const uid = currentUserId(req);
    const target = Number(q.userId) || uid || 0;
    const max = target ? maxFor(target) : MAX_PHOTOS;

    if (!target) return { userId: 0, max, editable: false, total: 0, photos: [] };

    const limit = Math.min(Math.max(Number(q.limit) || max, 1), max);
    const total = (db.prepare('SELECT COUNT(*) AS n FROM photos WHERE user_id = ?').get(target) as any)
      .n as number;
    const rows = db
      .prepare(
        `SELECT id, url, x, y, rotate, note, note_at AS noteAt, z, created_at AS createdAt
         FROM photos WHERE user_id = ?
         ORDER BY COALESCE(z, id) ASC, id ASC
         LIMIT ?`
      )
      .all(target, limit) as any[];

    return {
      userId: target,
      max,
      total,
      editable: !!uid && uid === target,
      photos: rows.map(shape),
    };
  });

  app.post('/api/photos', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const body = (req.body ?? {}) as { url?: string; x?: number; y?: number; rotate?: number };
    const url = String(body.url ?? '').trim();
    if (!url.startsWith('/uploads/')) return reply.code(400).send({ error: '请先上传图片' });
    if (!fs.existsSync(path.join(UPLOAD_DIR, path.basename(url)))) {
      return reply.code(400).send({ error: '图片文件不存在，请重新上传' });
    }

    const max = maxFor(uid);
    const count = (db.prepare('SELECT COUNT(*) AS n FROM photos WHERE user_id = ?').get(uid) as any)
      .n as number;
    if (count >= max) {
      return reply.code(409).send({ error: `照片墙最多 ${max} 张，先删掉几张吧` });
    }

    const existing = db
      .prepare('SELECT x, y FROM photos WHERE user_id = ?')
      .all(uid) as { x: number | null; y: number | null }[];
    const points = existing.filter(
      (e): e is { x: number; y: number } => typeof e.x === 'number' && typeof e.y === 'number'
    );
    const fallback = slotFor(count, points);
    const x = num(body.x, 0, 95) ?? fallback.x;
    const y = num(body.y, 0, 95) ?? fallback.y;
    const rotate = num(body.rotate, -30, 30) ?? fallback.rotate;
    const z = ((db.prepare('SELECT MAX(z) AS m FROM photos WHERE user_id = ?').get(uid) as any).m ??
      0) + 1;

    const info = db
      .prepare('INSERT INTO photos (user_id, url, x, y, rotate, z) VALUES (?, ?, ?, ?, ?, ?)')
      .run(uid, url, x, y, rotate, z);

    const row = db
      .prepare(
        'SELECT id, url, x, y, rotate, note, note_at AS noteAt, z, created_at AS createdAt FROM photos WHERE id = ?'
      )
      .get(Number(info.lastInsertRowid)) as any;

    return shape(row, count);
  });

  app.patch('/api/photos/:id', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const id = Number((req.params as any).id);
    const row = db
      .prepare('SELECT id, user_id, note, note_at AS noteAt FROM photos WHERE id = ?')
      .get(id) as any;
    if (!row) return reply.code(404).send({ error: '照片不存在' });
    if (row.user_id !== uid) return reply.code(403).send({ error: '只能编辑自己的照片' });

    const body = (req.body ?? {}) as {
      x?: number;
      y?: number;
      rotate?: number;
      z?: number;
      note?: string;
    };

    const sets: string[] = [];
    const values: any[] = [];
    const push = (col: string, value: any) => {
      sets.push(`${col} = ?`);
      values.push(value);
    };

    const x = num(body.x, 0, 95);
    const y = num(body.y, 0, 95);
    const rotate = num(body.rotate, -30, 30);
    const z = num(body.z, 0, 1e9);
    if (x !== undefined) push('x', x);
    if (y !== undefined) push('y', y);
    if (rotate !== undefined) push('rotate', rotate);
    if (z !== undefined) push('z', z);

    if (typeof body.note === 'string') {
      const note = body.note.slice(0, 500);
      push('note', note.trim() ? note : null);
      // 第一次写备注时记下时间，清空备注时把时间一起清掉
      push('note_at', note.trim() ? row.noteAt ?? new Date().toISOString() : null);
    }

    if (!sets.length) return reply.code(400).send({ error: '没有要修改的内容' });

    values.push(id);
    db.prepare(`UPDATE photos SET ${sets.join(', ')} WHERE id = ?`).run(...values);

    const updated = db
      .prepare(
        'SELECT id, url, x, y, rotate, note, note_at AS noteAt, z, created_at AS createdAt FROM photos WHERE id = ?'
      )
      .get(id) as any;
    return shape(updated, 0);
  });

  app.delete('/api/photos/:id', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const id = Number((req.params as any).id);
    const row = db.prepare('SELECT user_id FROM photos WHERE id = ?').get(id) as any;
    if (!row) return reply.code(404).send({ error: '照片不存在' });
    if (row.user_id !== uid) return reply.code(403).send({ error: '只能删除自己的照片' });

    db.prepare('DELETE FROM photos WHERE id = ?').run(id);
    return { ok: true };
  });
}
