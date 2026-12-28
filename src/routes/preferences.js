// Customer channel preferences:
//   GET /v1/users/:userId/preferences
//   PUT /v1/users/:userId/preferences
import { DEFAULT_PREFERENCES } from '../services/notification-service.js';
import { PreferencesSchema, formatIssues } from './schemas.js';
import { problem } from './notifications.js';

export async function preferenceRoutes(app, { store }) {
  app.get('/v1/users/:userId/preferences', async (request) => {
    return (await store.getPreferences(request.params.userId)) ?? DEFAULT_PREFERENCES;
  });

  app.put('/v1/users/:userId/preferences', async (request, reply) => {
    const parsed = PreferencesSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send(problem(400, 'Invalid preferences', formatIssues(parsed.error)));
    }
    return store.savePreferences(request.params.userId, parsed.data); // awaited by Fastify
  });
}
