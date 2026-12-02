import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';
import { currentUserId } from '../auth.js';
import { SHOP_ITEMS, findItem } from '../shop.js';

const CHECKIN_POINTS = 10;

/** 站点面向国内用户，签到日期统一按北京时间算 */
function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date());
}

function pointsOf(uid: number): number {
  const n = (db.prepare('SELECT COUNT(*) AS n FROM checkins WHERE user_id = ?').get(uid) as any)
    .n as number;
  const spent = (
    db.prepare('SELECT COALESCE(SUM(cost), 0) AS s FROM redemptions WHERE user_id = ?').get(uid) as any
  ).s as number;
  return n * CHECKIN_POINTS - spent;
}

function ownedOf(uid: number) {
  const row = db
    .prepare('SELECT photo_bonus AS photoBonus, avatar_ring AS ring, title FROM users WHERE id = ?')
    .get(uid) as any;
  return {
    photoBonus: row?.photoBonus ?? 0,
    avatarRing: !!row?.ring,
    title: row?.title ?? null,
  };
}

export async function pointsRoutes(app: FastifyInstance) {
  /* 签到状态 + 本月/全部签到日期 */
  app.get('/api/checkin', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const rows = db
      .prepare('SELECT date FROM checkins WHERE user_id = ? ORDER BY date')
      .all(uid) as { date: string }[];

    return {
      checkedToday: rows.some((r) => r.date === today()),
      days: rows.length,
      points: pointsOf(uid),
      step: CHECKIN_POINTS,
      dates: rows.map((r) => r.date),
    };
  });

  app.post('/api/checkin', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const date = today();

    // 事务 + UNIQUE 约束，双击/并发也只算一次
    try {
      db.exec('BEGIN IMMEDIATE');
      const exists = db
        .prepare('SELECT 1 FROM checkins WHERE user_id = ? AND date = ?')
        .get(uid, date);
      if (exists) {
        db.exec('ROLLBACK');
        return reply.code(409).send({ error: '今天已经签到过了，明天再来' });
      }
      db.prepare('INSERT INTO checkins (user_id, date) VALUES (?, ?)').run(uid, date);
      db.exec('COMMIT');
    } catch (e) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      if (String(e).includes('UNIQUE')) {
        return reply.code(409).send({ error: '今天已经签到过了，明天再来' });
      }
      throw e;
    }

    const rows = db
      .prepare('SELECT date FROM checkins WHERE user_id = ? ORDER BY date')
      .all(uid) as { date: string }[];

    return {
      ok: true,
      date,
      checkedToday: true,
      days: rows.length,
      points: pointsOf(uid),
      step: CHECKIN_POINTS,
      dates: rows.map((r) => r.date),
    };
  });

  /* 积分商店 */
  app.get('/api/shop', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    return { points: pointsOf(uid), items: SHOP_ITEMS, owned: ownedOf(uid) };
  });

  app.post('/api/shop/redeem', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const id = String((req.body as any)?.id ?? '');
    const item = findItem(id);
    if (!item) return reply.code(400).send({ error: '没有这个商品' });

    // 扣积分 + 落效果放在一个事务里，避免并发重复兑换把积分刷成负数
    try {
      db.exec('BEGIN IMMEDIATE');

      const owned = ownedOf(uid);
      if (item.id === 'ring' && owned.avatarRing) {
        db.exec('ROLLBACK');
        return reply.code(409).send({ error: '你已经拥有头像光环了' });
      }
      if (item.id.startsWith('title_')) {
        const title = item.id === 'title_night' ? '夜航员' : '守岛人';
        if (owned.title === title) {
          db.exec('ROLLBACK');
          return reply.code(409).send({ error: '已经戴着这个称号了' });
        }
      }

      const points = pointsOf(uid);
      if (points < item.cost) {
        db.exec('ROLLBACK');
        return reply.code(400).send({ error: `积分不够，还差 ${item.cost - points} 分` });
      }

      db.prepare('INSERT INTO redemptions (user_id, item, cost) VALUES (?, ?, ?)').run(
        uid,
        item.id,
        item.cost
      );

      if (item.id === 'photo3') {
        db.prepare('UPDATE users SET photo_bonus = photo_bonus + 3 WHERE id = ?').run(uid);
      } else if (item.id === 'ring') {
        db.prepare('UPDATE users SET avatar_ring = 1 WHERE id = ?').run(uid);
      } else if (item.id === 'title_night') {
        db.prepare('UPDATE users SET title = ? WHERE id = ?').run('夜航员', uid);
      } else if (item.id === 'title_keeper') {
        db.prepare('UPDATE users SET title = ? WHERE id = ?').run('守岛人', uid);
      }

      db.exec('COMMIT');
    } catch (e) {
      try {
        db.exec('ROLLBACK');
      } catch {
        /* ignore */
      }
      throw e;
    }

    return { ok: true, points: pointsOf(uid), owned: ownedOf(uid) };
  });
}
