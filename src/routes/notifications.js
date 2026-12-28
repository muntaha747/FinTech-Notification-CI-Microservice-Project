// Notification API:
//   POST /v1/notifications        send a notification (needs Idempotency-Key header)
//   GET  /v1/notifications/:id    get one notification and its delivery results
//   GET  /v1/notifications?userId get a customer's recent notifications
import { ListQuerySchema, SendNotificationSchema, formatIssues } from './schemas.js';

export async function notificationRoutes(app, { notificationService }) {
  app.post('/v1/notifications', async (request, reply) => {
    const idempotencyKey = request.headers['idempotency-key'];
    if (!idempotencyKey || idempotencyKey.length > 128) {
      return reply.code(400).send(problem(400, 'Idempotency-Key header is required (max 128 characters)'));
    }

    const parsed = SendNotificationSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(problem(400, 'Invalid request', formatIssues(parsed.error)));
    }

    try {
      const { notification, duplicate } = await notificationService.send({ ...parsed.data, idempotencyKey });
      return reply.code(duplicate ? 200 : 201).send(notification);
    } catch (error) {
      if (error.message.startsWith('Missing fields') || error.message.startsWith('Invalid fields')) {
        return reply.code(422).send(problem(422, error.message, undefined, request.id));
      }
      throw error;
    }
  });

  app.get('/v1/notifications/:id', async (request, reply) => {
    const notification = await notificationService.getById(request.params.id);
    if (!notification) return reply.code(404).send(problem(404, 'Notification not found'));
    return notification;
  });

  app.get('/v1/notifications', async (request, reply) => {
    const parsed = ListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send(problem(400, 'Invalid query', formatIssues(parsed.error)));
    }
    return { items: await notificationService.listByUser(parsed.data.userId, parsed.data.limit) };
  });
}

// RFC 9457 "problem details" error body.
export function problem(status, detail, errors, requestId) {
  return {
    type: 'about:blank',
    title: status >= 500 ? 'Internal Server Error' : 'Request could not be processed',
    status,
    detail,
    ...(errors ? { errors } : {}),
    ...(requestId ? { requestId } : {}),
  };
}
