import type { Notification } from '../api/notificationService';
import type { User } from '../store/authStore';

type Role = User['role'];

export interface NotificationLink {
  to: string;
  label: string;
}

/** The notifications page for a role: where the header bell's "View All Notifications" goes. */
export const notificationsPath = (role: Role | undefined): string =>
  role === 'RECRUITER' ? '/recruiter/notifications' : role === 'ADMIN' ? '/admin/notifications' : '/candidate/notifications';

/**
 * Where a notification leads for this role, or null when no page shows what it is about. Uses
 * what notification-service stores with each one: entityType + entityId, and for proctoring
 * alerts the assessment's templateId in `data`.
 */
export const notificationLink = (notification: Notification, role: Role | undefined): NotificationLink | null => {
  const base = role === 'RECRUITER' ? '/recruiter' : role === 'CANDIDATE' ? '/candidate' : null;
  if (!base) return null;

  switch (notification.entityType) {
    case 'APPLICATION':
      return notification.entityId
        ? { to: `${base}/applications/${notification.entityId}`, label: 'View application' }
        : null;
    case 'INTERVIEW':
      return { to: `${base}/interviews`, label: 'View interviews' };
    case 'ASSESSMENT_ASSIGNMENT':
      return role === 'CANDIDATE' ? { to: '/candidate/assessments', label: 'View assessments' } : null;
    case 'PROCTORING_EVENT': {
      if (role !== 'RECRUITER') return null;
      const templateId = notification.data?.templateId;
      return templateId
        ? { to: `/recruiter/assessments/${templateId}/monitor`, label: 'Open live monitor' }
        : { to: '/recruiter/assessments', label: 'View assessments' };
    }
    default:
      return null;
  }
};
