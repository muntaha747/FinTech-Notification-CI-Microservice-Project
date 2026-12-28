// In-memory storage for notifications and customer preferences.
// Swap this for PostgreSQL or DynamoDB later; the service only uses these methods.

export function createInMemoryStore({ maxNotifications = 10000 } = {}) {
  const notifications = new Map(); // id -> notification (insertion order = oldest first)
  const idempotency = new Map(); // idempotency key -> notification id
  const preferences = new Map(); // userId -> preferences

  return {
    saveNotification(notification) {
      notifications.set(notification.id, notification);
      if (notification.idempotencyKey) idempotency.set(notification.idempotencyKey, notification.id);
      // Bound memory use: evict the oldest notifications beyond the cap.
      // Their idempotency keys go too, so a very old key could send again —
      // acceptable for the in-memory store, a database store would keep keys longer.
      while (notifications.size > maxNotifications) {
        const oldestId = notifications.keys().next().value;
        const oldest = notifications.get(oldestId);
        notifications.delete(oldestId);
        if (oldest?.idempotencyKey) idempotency.delete(oldest.idempotencyKey);
      }
      return notification;
    },
    getNotification(id) {
      return notifications.get(id) ?? null;
    },
    findByIdempotencyKey(key) {
      const id = idempotency.get(key);
      return id ? notifications.get(id) : null;
    },
    listByUser(userId, limit = 50) {
      return [...notifications.values()]
        .filter((n) => n.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    },
    getPreferences(userId) {
      return preferences.get(userId) ?? null;
    },
    savePreferences(userId, prefs) {
      preferences.set(userId, prefs);
      return prefs;
    },
    async ping() {
      return true;
    },
  };
}
