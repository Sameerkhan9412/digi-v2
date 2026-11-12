import { z } from 'zod';
import { NOTIFICATION_TYPES } from '../constants';
import { paginationQuery } from './common';

export const notificationSchema = z.object({
  id: z.string(),
  type: z.enum(NOTIFICATION_TYPES),
  title: z.string(),
  body: z.string().nullable(),
  link: z.string().nullable(),
  readAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export type AppNotification = z.output<typeof notificationSchema>;

export const notificationListQuerySchema = z.object({
  unread: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  ...paginationQuery,
});

/** Types a user can switch on or off. ACCOUNT and SYSTEM messages are always sent. */
export const CONFIGURABLE_NOTIFICATION_TYPES = [
  'ENQUIRY_NEW',
  'QUOTATION_NEW',
  'QUOTATION_UPDATED',
  'MESSAGE_NEW',
  'BUY_LEAD_MATCH',
] as const;

export const notificationPreferenceSchema = z.object({
  type: z.enum(CONFIGURABLE_NOTIFICATION_TYPES),
  email: z.boolean(),
  inApp: z.boolean(),
  /** Android push (Later). Stored now so the app can honour it from day one. */
  push: z.boolean(),
});
export type NotificationPreference = z.output<typeof notificationPreferenceSchema>;

export const notificationPreferencesSchema = z.array(notificationPreferenceSchema);

export const updateNotificationPreferencesSchema = z.object({
  preferences: z
    .array(notificationPreferenceSchema)
    .min(1)
    .max(CONFIGURABLE_NOTIFICATION_TYPES.length),
});
