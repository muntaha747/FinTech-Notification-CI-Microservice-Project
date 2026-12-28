// Request validation rules for the API.
import { z } from 'zod';
import { NotificationType } from '../domain/templates.js';
import { Channel } from '../channels/index.js';

export const SendNotificationSchema = z.object({
  userId: z.string().min(1).max(64),
  type: z.enum(Object.values(NotificationType)),
  channels: z.array(z.enum(Object.values(Channel))).min(1).optional(),
  recipient: z
    .object({
      email: z.email().optional(),
      phone: z
        .string()
        .regex(/^\+[1-9]\d{7,14}$/, 'phone must be in E.164 format, e.g. +14165550123')
        .optional(),
      deviceToken: z.string().min(8).optional(),
    })
    .refine((r) => r.email || r.phone || r.deviceToken, 'recipient needs at least one of email, phone or deviceToken'),
  data: z.record(z.string(), z.unknown()).default({}),
});

export const PreferencesSchema = z.object({
  channels: z.object({
    EMAIL: z.boolean(),
    SMS: z.boolean(),
    PUSH: z.boolean(),
  }),
});

export const ListQuerySchema = z.object({
  userId: z.string().min(1).max(64),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

// Turns a zod error into a short list a client can read.
export function formatIssues(error) {
  return error.issues.map((issue) => ({ field: issue.path.join('.') || '(body)', message: issue.message }));
}
