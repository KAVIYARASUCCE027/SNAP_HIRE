import type { Notification } from '../api/notificationService';

/**
 * Keeps the header bell and the notifications page in step without a shared store: the bell owns
 * the live Socket.IO connection, the page owns the full list. Each side announces what it saw or
 * did, and each handler is idempotent, so hearing its own announcement does no harm.
 */
const RECEIVED = 'snaphire:notification-received';
const READ = 'snaphire:notifications-read';

/** The notifications just marked read, or 'all' after "mark all as read". */
export type ReadNotifications = string[] | 'all';

export const announceNotificationReceived = (notification: Notification): void => {
  window.dispatchEvent(new CustomEvent<Notification>(RECEIVED, { detail: notification }));
};

export const onNotificationReceived = (handler: (notification: Notification) => void): (() => void) => {
  const listener = (event: Event) => handler((event as CustomEvent<Notification>).detail);
  window.addEventListener(RECEIVED, listener);
  return () => window.removeEventListener(RECEIVED, listener);
};

export const announceNotificationsRead = (read: ReadNotifications): void => {
  window.dispatchEvent(new CustomEvent<ReadNotifications>(READ, { detail: read }));
};

export const onNotificationsRead = (handler: (read: ReadNotifications) => void): (() => void) => {
  const listener = (event: Event) => handler((event as CustomEvent<ReadNotifications>).detail);
  window.addEventListener(READ, listener);
  return () => window.removeEventListener(READ, listener);
};

/** Applies a read announcement to a list of notifications. */
export const markReadIn = (list: Notification[], read: ReadNotifications): Notification[] =>
  list.map((n) => (!n.read && (read === 'all' || read.includes(n.id)) ? { ...n, read: true } : n));
