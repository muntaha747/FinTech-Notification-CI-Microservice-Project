// MySQL storage for notifications and customer preferences (RDS in AWS).
// Same methods as the in-memory store in store.js, all async.
// Selected in app.js when DB_HOST is set.
import mysql from 'mysql2/promise';

export async function createMySQLStore(config) {
  const pool = mysql.createPool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_USERNAME,
    password: config.DB_PASSWORD,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

  // Fail fast at startup if MySQL is unreachable, and create tables.
  await pool.query('SELECT 1');
  await pool.query(`CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(64) NOT NULL PRIMARY KEY,
    idempotency_key VARCHAR(191) NULL UNIQUE,
    user_id VARCHAR(191) NOT NULL,
    payload JSON NOT NULL,
    created_at DATETIME(6) NOT NULL,
    INDEX idx_notifications_user_created (user_id, created_at)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  await pool.query(`CREATE TABLE IF NOT EXISTS preferences (
    user_id VARCHAR(191) NOT NULL PRIMARY KEY,
    payload JSON NOT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);

  return {
    async saveNotification(notification) {
      await pool.execute(
        'INSERT INTO notifications (id, idempotency_key, user_id, payload, created_at) VALUES (?, ?, ?, ?, ?) ' +
          'ON DUPLICATE KEY UPDATE payload = VALUES(payload)',
        [
          notification.id,
          notification.idempotencyKey ?? null,
          notification.userId,
          JSON.stringify(notification),
          new Date(notification.createdAt),
        ],
      );
      return notification;
    },
    async getNotification(id) {
      const [rows] = await pool.execute('SELECT payload FROM notifications WHERE id = ?', [id]);
      return rows[0] ? parsePayload(rows[0].payload) : null;
    },
    async findByIdempotencyKey(key) {
      const [rows] = await pool.execute(
        'SELECT payload FROM notifications WHERE idempotency_key = ?',
        [key],
      );
      return rows[0] ? parsePayload(rows[0].payload) : null;
    },
    async listByUser(userId, limit = 50) {
      const [rows] = await pool.execute(
        'SELECT payload FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
        [userId, String(limit)],
      );
      return rows.map((row) => parsePayload(row.payload));
    },
    async getPreferences(userId) {
      const [rows] = await pool.execute('SELECT payload FROM preferences WHERE user_id = ?', [userId]);
      return rows[0] ? parsePayload(rows[0].payload) : null;
    },
    async savePreferences(userId, prefs) {
      await pool.execute(
        'INSERT INTO preferences (user_id, payload) VALUES (?, ?) ON DUPLICATE KEY UPDATE payload = VALUES(payload)',
        [userId, JSON.stringify(prefs)],
      );
      return prefs;
    },
    async ping() {
      try {
        await pool.query('SELECT 1');
        return true;
      } catch {
        return false;
      }
    },
    async close() {
      await pool.end();
    },
  };
}

function parsePayload(payload) {
  return typeof payload === 'string' ? JSON.parse(payload) : payload;
}
