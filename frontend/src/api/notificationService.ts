import { apiClient } from './client';

export interface Notification {
  id: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  /** What the notification is about (APPLICATION, INTERVIEW, ASSESSMENT_ASSIGNMENT, PROCTORING_EVENT) and its id. */
  entityType?: string;
  entityId?: string;
  data?: Record<string, any>;
  createdAt: string;
  readAt?: string;
}

export interface NotificationPage {
  content: Notification[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  /** Whether older notifications follow this batch. */
  hasMore?: boolean;
}

export interface NotificationListParams {
  /** Only unread notifications. */
  unread?: boolean;
  /** Continue after this notification time (the oldest one already shown), for "load more". */
  before?: string;
  size?: number;
}

export const notificationService = {
  /** GET /notifications returns a page wrapper ({content, page, size, ...}), not a bare array —
   * the apiClient interceptor only auto-unwraps a {data, traceId} shape, so this reads .content
   * itself rather than the response body directly. */
  getAll: async (): Promise<Notification[]> => {
    const response = await apiClient.get<NotificationPage>('/notifications');
    return response.data.content;
  },

  /** One batch for the notifications page, newest first. */
  list: async ({ unread, before, size }: NotificationListParams = {}): Promise<NotificationPage> => {
    const response = await apiClient.get<NotificationPage>('/notifications', {
      params: { ...(unread ? { unread: true } : {}), ...(before ? { before } : {}), ...(size ? { size } : {}) },
    });
    return response.data;
  },

  getUnreadCount: async (): Promise<number> => {
    const response = await apiClient.get<{ count: number }>('/notifications/unread-count');
    return response.data.count;
  },

  markRead: async (id: string): Promise<void> => {
    await apiClient.patch(`/notifications/${id}/read`);
  },

  markAllRead: async (): Promise<void> => {
    await apiClient.patch('/notifications/read-all');
  }
};
