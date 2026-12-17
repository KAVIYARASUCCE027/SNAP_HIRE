import { describe, it, expect } from 'vitest';
import { notificationLink, notificationsPath } from './notificationLinks';
import type { Notification } from '../api/notificationService';

const note = (over: Partial<Notification>): Notification => ({
  id: 'n1', userId: 'u1', type: 'X', title: 'Title', message: 'Message', read: false,
  createdAt: '2026-11-21T07:18:00.000Z', ...over,
});

describe('notificationLink', () => {
  it('opens the application in the reader’s own area', () => {
    const application = note({ entityType: 'APPLICATION', entityId: 'app-1' });
    expect(notificationLink(application, 'CANDIDATE')).toEqual({ to: '/candidate/applications/app-1', label: 'View application' });
    expect(notificationLink(application, 'RECRUITER')).toEqual({ to: '/recruiter/applications/app-1', label: 'View application' });
  });

  it('opens the live monitor for a proctoring alert when it names the assessment', () => {
    expect(notificationLink(note({ entityType: 'PROCTORING_EVENT', entityId: 'att-1', data: { templateId: 't-9' } }), 'RECRUITER'))
      .toEqual({ to: '/recruiter/assessments/t-9/monitor', label: 'Open live monitor' });
    expect(notificationLink(note({ entityType: 'PROCTORING_EVENT', entityId: 'att-1' }), 'RECRUITER'))
      .toEqual({ to: '/recruiter/assessments', label: 'View assessments' });
  });

  it('only links what the reader has a page for', () => {
    expect(notificationLink(note({ entityType: 'ASSESSMENT_ASSIGNMENT', entityId: 'as-1' }), 'CANDIDATE'))
      .toEqual({ to: '/candidate/assessments', label: 'View assessments' });
    expect(notificationLink(note({ entityType: 'ASSESSMENT_ASSIGNMENT', entityId: 'as-1' }), 'RECRUITER')).toBeNull();
    expect(notificationLink(note({ entityType: 'APPLICATION' }), 'CANDIDATE')).toBeNull(); // no id to open
    expect(notificationLink(note({ entityType: 'APPLICATION', entityId: 'app-1' }), 'ADMIN')).toBeNull();
    expect(notificationLink(note({ entityType: 'SOMETHING_NEW', entityId: 'x' }), 'CANDIDATE')).toBeNull();
  });
});

describe('notificationsPath', () => {
  it('is the notifications page in the reader’s own area', () => {
    expect(notificationsPath('CANDIDATE')).toBe('/candidate/notifications');
    expect(notificationsPath('RECRUITER')).toBe('/recruiter/notifications');
    expect(notificationsPath('ADMIN')).toBe('/admin/notifications');
  });
});
