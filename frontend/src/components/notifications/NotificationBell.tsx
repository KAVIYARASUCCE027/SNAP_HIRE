import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import { Bell, Check, MailOpen } from 'lucide-react';
import { notificationService } from '../../api/notificationService';
import type { Notification } from '../../api/notificationService';
import useAuthStore from '../../store/authStore';
import { GATEWAY_URL } from '../../api/client';
import { tidyNotificationText } from '../../utils/format';
import { notificationsPath } from '../../utils/notificationLinks';
import {
  announceNotificationReceived, announceNotificationsRead, markReadIn, onNotificationsRead,
} from '../../utils/notificationEvents';

const NotificationBell: React.FC = () => {
  const { isAuthenticated, token, user } = useAuthStore();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !token) return;

    const fetchCount = async () => {
      try {
        const count = await notificationService.getUnreadCount();
        setUnreadCount(count);
      } catch { /* ignore */ }
    };
    fetchCount();

    socketRef.current = io(GATEWAY_URL, {
      path: '/ws/notifications/socket.io',
      auth: { token },
      transports: ['websocket', 'polling']
    });

    socketRef.current.on('notification', (newNotif: Notification) => {
      setUnreadCount(prev => prev + 1);
      setNotifications(prev => [newNotif, ...prev]);
      announceNotificationReceived(newNotif); // an open notifications page lists it too
    });

    // Notifications marked read elsewhere (the notifications page): drop them from the badge.
    const stopListening = onNotificationsRead((read) => {
      setNotifications(prev => markReadIn(prev, read));
      fetchCount();
    });

    return () => {
      stopListening();
      if (socketRef.current) {
        socketRef.current.disconnect();
      }
    };
  }, [isAuthenticated, token]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleToggle = async () => {
    if (!isOpen) {
      setIsLoading(true);
      try {
        const data = await notificationService.getAll();
        setNotifications(data);
      } catch { /* ignore */ }
      setIsLoading(false);
    }
    setIsOpen(!isOpen);
  };

  const handleMarkRead = async (id: string) => {
    try {
      await notificationService.markRead(id);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
      announceNotificationsRead([id]);
    } catch { /* ignore */ }
  };

  const handleMarkAllRead = async () => {
    try {
      await notificationService.markAllRead();
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      setUnreadCount(0);
      announceNotificationsRead('all');
    } catch { /* ignore */ }
  };

  const handleViewAll = () => {
    setIsOpen(false);
    navigate(notificationsPath(user?.role));
  };

  if (!isAuthenticated) return null;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={handleToggle}
        className="btn btn-ghost btn-icon relative text-secondary-500 hover:text-primary transition-colors"
        aria-label="Notifications"
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="notification-count-badge">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="notification-panel">
          <div className="notification-panel-header">
            <h3 className="notification-panel-title">Notifications</h3>
            {unreadCount > 0 && (
              <button type="button" onClick={handleMarkAllRead} className="notification-link-button">
                <Check size={12} /> Mark all read
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {isLoading ? (
              <div className="p-8 text-center flex flex-col items-center justify-center text-muted">
                <span className="spinner spinner-sm mb-2"></span>
                <span className="text-sm font-medium">Loading notifications...</span>
              </div>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center flex flex-col items-center justify-center text-muted">
                <div className="notification-empty-icon">
                  <Bell size={20} />
                </div>
                <p className="notification-empty-title">You're all caught up!</p>
                <p className="text-xs mt-1">No new notifications at the moment.</p>
              </div>
            ) : (
              <div className="divide-y divide-light">
                {notifications.slice(0, 20).map(n => (
                  <div
                    key={n.id}
                    onClick={() => !n.read && handleMarkRead(n.id)}
                    className={`notification-row ${!n.read ? 'notification-row-unread' : ''}`}
                  >
                    <div className="notification-icon">
                      {!n.read ? <MailOpen size={16} /> : <Check size={16} />}
                    </div>
                    <div className="notification-body">
                      <div className="flex justify-between items-start mb-1">
                        <p className="notification-title">{n.title || n.type}</p>
                        {!n.read && <span className="notification-unread-dot"></span>}
                      </div>
                      <p className="notification-message">{tidyNotificationText(n.message)}</p>
                      <p className="notification-timestamp">
                        {new Date(n.createdAt).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {notifications.length > 0 && (
            <div className="notification-panel-footer">
              <button type="button" className="notification-link-button notification-view-all" onClick={handleViewAll}>
                View All Notifications
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default NotificationBell;

