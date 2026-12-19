import { useDeployment, visibleNotification } from '../../context/deployment';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { Sheet } from '../ui/Overlay';
import Icon from '../ui/Icon';
import { apiRequest } from '../../utils/api';
import { useToast } from '../../context/ToastContext';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'analytics', label: 'Analytics' },
  { id: 'security', label: 'Security' },
  { id: 'billing', label: 'Billing' },
  { id: 'system', label: 'System' }
];

const ICONS = {
  analytics: 'trend',
  security: 'shield',
  billing: 'card',
  system: 'info'
};

export default function NotificationsSheet({ open, onClose, onCountChange }) {
  const { cloud } = useDeployment();
  const [tab, setTab] = useState('all');
  const [notifications, setNotifications] = useState([]);
  const [loadError, setLoadError] = useState(false);

  const { showToast } = useToast();

  const loadNotifications = useCallback(async () => {
    try {
      const data = await apiRequest('/notifications');
      if (!Array.isArray(data)) throw new Error('Invalid notifications');
      setLoadError(false);
      const formatted = data.filter(item => visibleNotification(item, cloud)).map((n) => ({
        id: n.id,
        cat: Object.hasOwn(ICONS, n.type) ? n.type : 'system',
        title: n.title,
        body: n.message || n.body,
        time: new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        unread: !n.is_read
      }));
      setNotifications(formatted);
    } catch {
      setLoadError(true);
    }
  }, [cloud]);

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(() => {
      if (!document.hidden) loadNotifications();
    }, 60000);
    return () => clearInterval(timer);
  }, [loadNotifications, open]);

  const unreadCount = useMemo(() => notifications.filter((n) => n.unread).length, [notifications]);

  useEffect(() => {
    onCountChange?.(unreadCount);
  }, [unreadCount, onCountChange]);

  const filtered = useMemo(() => {
    if (tab === 'all') return notifications;
    return notifications.filter((n) => n.cat === tab);
  }, [notifications, tab]);

  const markAllRead = async () => {
    try {
      await apiRequest('/notifications/read-all', { method: 'PUT' });
    } catch {
      showToast('Could not mark notifications as read.', 'error');
      return;
    }
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    showToast('All notifications marked as read');
  };

  const markOneRead = async (id) => {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: 'PUT' });
    } catch {
      showToast('Could not mark notifications as read.', 'error');
      return;
    }
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Notifications"
      description={`${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`}
      footer={
        <div className="flex w-full items-center justify-between">
          <button type="button" className="btn btn--ghost btn--sm" onClick={markAllRead}>
            Mark all read
          </button>
          <button type="button" className="btn btn--sm" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <div className="tabs mb-4" role="tablist">
        {TABS.filter(t => cloud || t.id !== 'billing').map((t) => (
          <button
            key={t.id}
            type="button"
            className="tab"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loadError && <p role="alert">Couldn’t refresh notifications. Reopen to retry.</p>}
      {filtered.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground text-sm">
          No notifications in this category.
        </div>
      ) : (
        <div className="notif-list">
          {filtered.map((n) => (
            <button
              key={n.id}
              type="button"
              className={`notif-item text-left w-full ${n.unread ? 'is-unread' : ''}`}
              onClick={() => markOneRead(n.id)}
            >
              <span className={`notif-icon notif-icon--${n.cat}`} aria-hidden="true">
                <Icon name={ICONS[n.cat] || 'info'} size={15} />
              </span>
              <span className="notif-text flex-1">
                <span className="notif-title block">{n.title}</span>
                <span className="notif-body block text-xs">{n.body}</span>
              </span>
              <span className="notif-time text-xs">{n.time}</span>
              {n.unread ? <span className="unread-dot" aria-label="Unread" /> : null}
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}
