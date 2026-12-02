import type { FastifyInstance } from 'fastify';
import { db, isFriend } from '../db.js';
import { currentUserId } from '../auth.js';
import { isOnline, sendTo } from '../presence.js';
import { maskUsername } from '../users.js';

const userCols = `u.id, u.username, u.display_name AS displayName, u.avatar`;

export async function messageRoutes(app: FastifyInstance) {
  /* 会话列表：最后一条消息 + 未读数 */
  app.get('/api/conversations', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });

    const rows = db
      .prepare(
        `SELECT m.id AS lastId, m.content AS lastText, m.created_at AS at,
                ${userCols},
                (SELECT COUNT(*) FROM messages x
                  WHERE x.sender_id = u.id AND x.receiver_id = ? AND x.read_at IS NULL) AS unread
         FROM messages m
         JOIN users u ON u.id = CASE WHEN m.sender_id = ? THEN m.receiver_id ELSE m.sender_id END
         WHERE m.id IN (
           SELECT MAX(id) FROM messages
           WHERE sender_id = ? OR receiver_id = ?
           GROUP BY CASE WHEN sender_id = ? THEN receiver_id ELSE sender_id END
         )
         ORDER BY m.id DESC`
      )
      .all(uid, uid, uid, uid, uid) as any[];

    return {
      conversations: rows.map((r) => ({
        user: {
          id: r.id,
          username: maskUsername(r.username),
          displayName: r.displayName,
          avatar: r.avatar,
        },
        lastText: r.lastText,
        at: r.at,
        unread: r.unread,
        online: isOnline(r.id),
      })),
    };
  });

  /* 与某个人的聊天记录 */
  app.get('/api/messages/:peerId', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const peer = Number((req.params as any).peerId);

    const rows = db
      .prepare(
        `SELECT id, sender_id AS fromUserId, receiver_id AS toUserId, content,
                created_at AS at, read_at AS readAt
         FROM messages
         WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
         ORDER BY id ASC
         LIMIT 300`
      )
      .all(uid, peer, peer, uid);

    // 打开会话即把对方发来的消息标记已读
    db.prepare(
      "UPDATE messages SET read_at = datetime('now') WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL"
    ).run(peer, uid);

    return { messages: rows };
  });

  /* 发消息：只允许好友之间 */
  app.post('/api/messages', async (req, reply) => {
    const uid = currentUserId(req);
    if (!uid) return reply.code(401).send({ error: '请先登录' });
    const { to, content } = (req.body ?? {}) as { to?: number; content?: string };
    const peer = Number(to);
    const text = String(content ?? '').trim();

    if (!peer || !text) return reply.code(400).send({ error: '消息不能为空' });
    if (text.length > 2000) return reply.code(400).send({ error: '消息太长了' });
    if (!isFriend(uid, peer)) return reply.code(403).send({ error: '只能给好友发消息' });

    const info = db
      .prepare('INSERT INTO messages (sender_id, receiver_id, content) VALUES (?, ?, ?)')
      .run(uid, peer, text);
    const id = Number(info.lastInsertRowid);

    const row = db
      .prepare(
        `SELECT id, sender_id AS fromUserId, receiver_id AS toUserId, content,
                created_at AS at, read_at AS readAt FROM messages WHERE id = ?`
      )
      .get(id);

    // 实时推给对方，同时回推给自己（多端同步）
    sendTo(peer, { type: 'message', message: row });
    sendTo(uid, { type: 'message', message: row });

    return { message: row };
  });
}
