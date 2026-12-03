import type { FastifyInstance } from 'fastify';
import { db } from '../db.js';
import { onlineCount } from '../presence.js';

export async function statsRoutes(app: FastifyInstance) {
  app.get('/api/stats', async () => {
    const n = (sql: string) => (db.prepare(sql).get() as any).n as number;
    return {
      posts: n("SELECT COUNT(*) AS n FROM posts WHERE status = 'published' AND hidden = 0"),
      users: n('SELECT COUNT(*) AS n FROM users'),
      likes: n('SELECT COUNT(*) AS n FROM likes'),
      online: onlineCount(),
    };
  });
}
