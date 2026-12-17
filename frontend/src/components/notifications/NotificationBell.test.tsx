import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NotificationBell from './NotificationBell';
import { notificationService } from '../../api/notificationService';
import useAuthStore from '../../store/authStore';
import { announceNotificationsRead } from '../../utils/notificationEvents';

vi.mock('socket.io-client', () => ({ io: vi.fn(() => ({ on: vi.fn(), disconnect: vi.fn() })) }));

vi.mock('../../api/notificationService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/notificationService')>();
  return {
    ...actual,
    notificationService: {
      ...actual.notificationService,
      getAll: vi.fn(),
      getUnreadCount: vi.fn(),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    },
  };
});

const renderBell = () =>
  render(
    <MemoryRouter initialEntries={['/recruiter/dashboard']}>
      <Routes>
        <Route path="/recruiter/dashboard" element={<NotificationBell />} />
        <Route path="/recruiter/notifications" element={<div>Notifications page</div>} />
      </Routes>
    </MemoryRouter>,
  );

describe('NotificationBell', () => {
  beforeEach(() => {
    useAuthStore.setState({
      user: { id: 'recruiter-1', email: 'recruiter@example.test', role: 'RECRUITER' }, isAuthenticated: true, token: 'token',
    });
    vi.mocked(notificationService.getUnreadCount).mockReset().mockResolvedValue(1);
    vi.mocked(notificationService.getAll).mockReset().mockResolvedValue([{
      id: 'n1', userId: 'recruiter-1', type: 'NEW_APPLICATION', title: 'New Application',
      message: 'Ananya Rao applied for Product Designer.', read: false, createdAt: '2026-11-21T07:18:00.000Z',
    }]);
  });

  it('opens the notifications page from "View All Notifications"', async () => {
    renderBell();

    fireEvent.click(screen.getByRole('button', { name: 'Notifications' }));
    fireEvent.click(await screen.findByRole('button', { name: 'View All Notifications' }));

    expect(await screen.findByText('Notifications page')).toBeInTheDocument();
  });

  it('takes notifications read on the notifications page off its badge', async () => {
    renderBell();
    expect(await screen.findByText('1')).toBeInTheDocument();

    vi.mocked(notificationService.getUnreadCount).mockResolvedValue(0);
    act(() => announceNotificationsRead(['n1']));

    await waitFor(() => expect(screen.queryByText('1')).not.toBeInTheDocument());
  });
});
