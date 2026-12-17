import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle, ArrowRight, Bell, Calendar, CheckCheck, ClipboardCheck, FileText, RotateCcw, ShieldAlert,
  type LucideIcon,
} from 'lucide-react';
import { notificationService, type Notification } from '../../api/notificationService';
import { getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';
import useAuthStore from '../../store/authStore';
import { formatDateTime, formatRelativeTime, tidyNotificationText } from '../../utils/format';
import { notificationLink } from '../../utils/notificationLinks';
import {
  announceNotificationsRead, markReadIn, onNotificationReceived, onNotificationsRead,
} from '../../utils/notificationEvents';

const PAGE_SIZE = 20;

type Filter = 'all' | 'unread';

const ICONS: Record<string, LucideIcon> = {
  APPLICATION: FileText,
  INTERVIEW: Calendar,
  ASSESSMENT_ASSIGNMENT: ClipboardCheck,
  PROCTORING_EVENT: ShieldAlert,
};

const INTRO: Record<string, { subtitle: string; empty: string }> = {
  CANDIDATE: {
    subtitle: 'Updates on your applications, interviews and assessments.',
    empty: 'When something changes on your applications, interviews or assessments, it shows up here.',
  },
  RECRUITER: {
    subtitle: 'New applicants and assessment alerts for your jobs.',
    empty: 'When candidates apply to your jobs or an assessment raises an alert, it shows up here.',
  },
};
const DEFAULT_INTRO = {
  subtitle: 'Everything SnapHire has told you, newest first.',
  empty: 'Your notifications will show up here.',
};

/** Keeps the first copy of each notification (a live one can also arrive in a loaded batch). */
const withoutDuplicates = (list: Notification[]): Notification[] => {
  const seen = new Set<string>();
  return list.filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true)));
};

/**
 * Every notification for the signed-in user, shared by the candidate, recruiter and admin areas.
 * The header bell shows only the latest few; this page lists them all (older ones on demand),
 * filters to unread, marks them read, and links each one to the page it is about.
 */
const NotificationsPage: React.FC = () => {
  const role = useAuthStore((state) => state.user?.role);
  const { success, error: showError } = useToast();
  const intro = (role && INTRO[role]) || DEFAULT_INTRO;

  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // Only the newest request may update the list, so a slow answer for a tab the reader has
  // already left cannot overwrite the current one.
  const latestRequest = useRef(0);

  const refreshUnreadCount = useCallback(() => {
    notificationService.getUnreadCount().then(setUnreadCount).catch(() => undefined);
  }, []);

  // The first batch for the current tab (again after "Try Again", which bumps reloadKey).
  useEffect(() => {
    const request = ++latestRequest.current;
    Promise.all([
      notificationService.list({ unread: filter === 'unread', size: PAGE_SIZE }),
      notificationService.getUnreadCount(),
    ])
      .then(([batch, unread]) => {
        if (request !== latestRequest.current) return;
        setItems(batch.content);
        setHasMore(Boolean(batch.hasMore));
        setUnreadCount(unread);
        setLoadError(null);
      })
      .catch((err) => {
        if (request === latestRequest.current) setLoadError(getErrorMessage(err));
      })
      .finally(() => {
        if (request === latestRequest.current) setLoading(false);
      });
  }, [filter, reloadKey]);

  // New notifications arrive over the bell's live connection; read ones may be marked in the bell.
  useEffect(() => onNotificationReceived((notification) => {
    setItems((prev) => withoutDuplicates([notification, ...prev]));
    refreshUnreadCount();
  }), [refreshUnreadCount]);

  useEffect(() => onNotificationsRead((read) => {
    setItems((prev) => markReadIn(prev, read));
    refreshUnreadCount();
  }), [refreshUnreadCount]);

  const changeFilter = (next: Filter) => {
    if (next === filter) return;
    setLoading(true);
    setItems([]);
    setFilter(next);
  };

  const retry = () => {
    setLoading(true);
    setLoadError(null);
    setReloadKey((key) => key + 1);
  };

  const loadMore = async () => {
    const oldest = items[items.length - 1];
    if (!oldest) return;
    const request = latestRequest.current;
    setLoadingMore(true);
    try {
      const batch = await notificationService.list({
        unread: filter === 'unread', before: oldest.createdAt, size: PAGE_SIZE,
      });
      if (request !== latestRequest.current) return;
      setItems((prev) => withoutDuplicates([...prev, ...batch.content]));
      setHasMore(Boolean(batch.hasMore));
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const markRead = async (notification: Notification) => {
    if (notification.read) return;
    setItems((prev) => markReadIn(prev, [notification.id]));
    setUnreadCount((count) => Math.max(0, count - 1));
    try {
      await notificationService.markRead(notification.id);
      announceNotificationsRead([notification.id]);
    } catch (err) {
      setItems((prev) => prev.map((n) => (n.id === notification.id ? { ...n, read: false } : n)));
      setUnreadCount((count) => count + 1);
      showError(getErrorMessage(err));
    }
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    try {
      await notificationService.markAllRead();
      setItems((prev) => markReadIn(prev, 'all'));
      setUnreadCount(0);
      announceNotificationsRead('all');
      success('All notifications marked as read.');
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setMarkingAll(false);
    }
  };

  const renderList = () => {
    if (loading) {
      return (
        <div className="notifications-list" aria-busy="true" aria-label="Loading notifications">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="notifications-item">
              <div className="skeleton skeleton-avatar" style={{ width: '2.5rem', height: '2.5rem' }} />
              <div className="flex-1">
                <div className="skeleton skeleton-text" style={{ width: '40%' }} />
                <div className="skeleton skeleton-text-sm" style={{ width: '85%' }} />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (loadError) {
      return (
        <div className="empty-state card p-12">
          <AlertCircle className="empty-state-icon" />
          <div className="empty-state-title">Couldn't load your notifications</div>
          <div className="empty-state-text">{loadError}</div>
          <button type="button" onClick={retry} className="btn btn-outline"><RotateCcw size={15} /> Try Again</button>
        </div>
      );
    }

    if (items.length === 0) {
      return filter === 'unread' ? (
        <div className="empty-state card p-12">
          <CheckCheck className="empty-state-icon" />
          <div className="empty-state-title">You're all caught up</div>
          <div className="empty-state-text">You have no unread notifications.</div>
          <button type="button" onClick={() => changeFilter('all')} className="btn btn-outline">Show all notifications</button>
        </div>
      ) : (
        <div className="empty-state card p-12">
          <Bell className="empty-state-icon" />
          <div className="empty-state-title">No notifications yet</div>
          <div className="empty-state-text">{intro.empty}</div>
        </div>
      );
    }

    return (
      <>
        <ul className="notifications-list">
          {items.map((notification) => {
            const Icon = ICONS[notification.entityType ?? ''] ?? Bell;
            const link = notificationLink(notification, role);
            return (
              <li
                key={notification.id}
                className={`notifications-item ${notification.read ? '' : 'notifications-item-unread'}`}
              >
                <span className="notifications-item-icon" aria-hidden="true"><Icon size={18} /></span>
                <div className="notifications-item-body">
                  <div className="notifications-item-head">
                    <h3 className="notifications-item-title">
                      {notification.title || 'Notification'}
                      {!notification.read && <span className="sr-only"> (unread)</span>}
                    </h3>
                    <time
                      className="notifications-item-time"
                      dateTime={notification.createdAt}
                      title={formatDateTime(notification.createdAt)}
                    >
                      {formatRelativeTime(notification.createdAt)}
                    </time>
                  </div>
                  <p className="notifications-item-message">{tidyNotificationText(notification.message)}</p>
                  {(link || !notification.read) && (
                    <div className="notifications-item-actions">
                      {link && (
                        <Link to={link.to} className="notifications-item-link" onClick={() => void markRead(notification)}>
                          {link.label} <ArrowRight size={13} />
                        </Link>
                      )}
                      {!notification.read && (
                        <button type="button" className="notifications-item-mark" onClick={() => void markRead(notification)}>
                          Mark as read
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {!notification.read && <span className="notifications-item-dot" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
        {hasMore && (
          <div className="notifications-more">
            <button type="button" className="btn btn-secondary" onClick={() => void loadMore()} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Load older notifications'}
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="apps-page notifications-page">
      <div className="apps-toolbar">
        <div>
          <h1 className="text-2xl font-extrabold">Notifications</h1>
          <p className="text-muted text-sm">{intro.subtitle}</p>
        </div>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => void markAllRead()}
          disabled={unreadCount === 0 || markingAll || loading}
        >
          <CheckCheck size={16} /> Mark all as read
        </button>
      </div>

      <div className="apps-status-tabs" role="group" aria-label="Which notifications to show">
        <button
          type="button"
          className={`apps-status-tab ${filter === 'all' ? 'active' : ''}`}
          aria-pressed={filter === 'all'}
          onClick={() => changeFilter('all')}
        >
          All
        </button>
        <button
          type="button"
          className={`apps-status-tab ${filter === 'unread' ? 'active' : ''}`}
          aria-pressed={filter === 'unread'}
          onClick={() => changeFilter('unread')}
        >
          Unread{unreadCount > 0 && <span>({unreadCount})</span>}
        </button>
      </div>

      {renderList()}
    </div>
  );
};

export default NotificationsPage;
