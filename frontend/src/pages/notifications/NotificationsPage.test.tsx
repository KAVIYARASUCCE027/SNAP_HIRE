import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NotificationsPage from './NotificationsPage';
import { notificationService, type Notification, type NotificationPage } from '../../api/notificationService';
import { ToastProvider } from '../../contexts/ToastContext';
import useAuthStore from '../../store/authStore';
import { announceNotificationReceived, onNotificationsRead, type ReadNotifications } from '../../utils/notificationEvents';

vi.mock('../../api/notificationService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/notificationService')>();
  return {
    ...actual,
    notificationService: {
      ...actual.notificationService,
      list: vi.fn(),
      getUnreadCount: vi.fn(),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    },
  };
});

const note = (over: Partial<Notification> = {}): Notification => ({
  id: 'n1',
  userId: 'recruiter-1',
  type: 'NEW_APPLICATION',
  title: 'New Application',
  message: 'Ananya Rao applied for Product Designer.',
  read: false,
  entityType: 'APPLICATION',
  entityId: 'app-1',
  createdAt: '2026-11-21T07:18:00.000Z',
  ...over,
});

const proctoringAlert = note({
  id: 'n2', type: 'PROCTORING_PHONE_DETECTED', title: 'Proctoring Alert', read: true,
  message: 'A phone was detected on camera during a candidate’s assessment.',
  entityType: 'PROCTORING_EVENT', entityId: 'attempt-1', data: { templateId: 't-9' },
  createdAt: '2026-11-20T10:00:00.000Z',
});

const batch = (content: Notification[], hasMore = false): NotificationPage => ({
  content, page: 0, size: 20, totalElements: content.length, totalPages: 1, hasMore,
});

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/recruiter/notifications']}>
      <ToastProvider>
        <Routes>
          <Route path="/recruiter/notifications" element={<NotificationsPage />} />
          <Route path="/recruiter/applications/:applicationId" element={<div>Application page</div>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  );

describe('NotificationsPage', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'recruiter-1', email: 'recruiter@example.test', role: 'RECRUITER' }, isAuthenticated: true, token: 'token',
    });
    vi.mocked(notificationService.list).mockReset();
    vi.mocked(notificationService.getUnreadCount).mockReset().mockResolvedValue(1);
    vi.mocked(notificationService.markRead).mockReset().mockResolvedValue(undefined);
    vi.mocked(notificationService.markAllRead).mockReset().mockResolvedValue(undefined);
  });

  it('lists every notification with a link to what it is about', async () => {
    vi.mocked(notificationService.list).mockResolvedValue(batch([note(), proctoringAlert]));

    renderPage();

    expect(await screen.findByText('Ananya Rao applied for Product Designer.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View application/ })).toHaveAttribute('href', '/recruiter/applications/app-1');
    expect(screen.getByRole('link', { name: /Open live monitor/ })).toHaveAttribute('href', '/recruiter/assessments/t-9/monitor');
    expect(screen.getByRole('button', { name: /Unread\s*\(1\)/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Mark as read' })).toHaveLength(1); // only the unread one
    expect(notificationService.list).toHaveBeenCalledWith({ unread: false, size: 20 });
  });

  it('marks a notification read when it is opened', async () => {
    vi.mocked(notificationService.list).mockResolvedValue(batch([note()]));
    renderPage();

    fireEvent.click(await screen.findByRole('link', { name: /View application/ }));

    expect(await screen.findByText('Application page')).toBeInTheDocument();
    expect(notificationService.markRead).toHaveBeenCalledWith('n1');
  });

  it('shows only unread notifications on the Unread tab', async () => {
    vi.mocked(notificationService.list).mockResolvedValueOnce(batch([note(), proctoringAlert])).mockResolvedValueOnce(batch([]));
    renderPage();
    await screen.findByText('Ananya Rao applied for Product Designer.');

    fireEvent.click(screen.getByRole('button', { name: /Unread/ }));

    expect(await screen.findByText("You're all caught up")).toBeInTheDocument();
    expect(notificationService.list).toHaveBeenLastCalledWith({ unread: true, size: 20 });
  });

  it('marks everything read and tells the header bell', async () => {
    vi.mocked(notificationService.list).mockResolvedValue(batch([note()]));
    const announced: ReadNotifications[] = [];
    const stop = onNotificationsRead((read) => announced.push(read));
    renderPage();
    await screen.findByRole('button', { name: 'Mark as read' });

    fireEvent.click(screen.getByRole('button', { name: /Mark all as read/ }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark as read' })).not.toBeInTheDocument());
    expect(notificationService.markAllRead).toHaveBeenCalled();
    expect(announced).toContain('all');
    stop();
  });

  it('loads older notifications after the oldest one shown', async () => {
    vi.mocked(notificationService.list)
      .mockResolvedValueOnce(batch([note()], true))
      .mockResolvedValueOnce(batch([proctoringAlert], false));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Load older notifications' }));

    expect(await screen.findByText('Proctoring Alert')).toBeInTheDocument();
    expect(notificationService.list).toHaveBeenLastCalledWith({ unread: false, before: '2026-11-21T07:18:00.000Z', size: 20 });
    expect(screen.queryByRole('button', { name: 'Load older notifications' })).not.toBeInTheDocument();
  });

  it('adds a notification that arrives while the page is open', async () => {
    vi.mocked(notificationService.list).mockResolvedValue(batch([proctoringAlert]));
    renderPage();
    await screen.findByText('Proctoring Alert');

    act(() => announceNotificationReceived(note({ id: 'n9', message: 'Priya Nair applied for DevOps Engineer.' })));

    expect(await screen.findByText('Priya Nair applied for DevOps Engineer.')).toBeInTheDocument();
  });

  it('offers a retry when the list cannot be loaded', async () => {
    vi.mocked(notificationService.list)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(batch([note()]));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /Try Again/ }));

    expect(await screen.findByText('Ananya Rao applied for Product Designer.')).toBeInTheDocument();
  });
});
