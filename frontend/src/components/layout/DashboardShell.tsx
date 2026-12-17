import React, { useState, type ReactNode } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Briefcase, Menu, X, LogOut, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import useAuthStore from '../../store/authStore';
import { useProfileName } from '../../hooks/useProfileName';
import NotificationBell from '../notifications/NotificationBell';

export interface DashboardNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Exact-match only (for a root "Dashboard" link that would otherwise match every sub-route). */
  end?: boolean;
  badge?: string;
  /** 'muted' for a status label such as "Soon" (a page that isn't built yet), so it doesn't read as a highlight like "New". */
  badgeTone?: 'primary' | 'muted';
}

interface DashboardShellProps {
  navItems: DashboardNavItem[];
  roleLabel: string;
  /** Extra content rendered below the nav links (e.g. a promo card) — hidden when collapsed. */
  sidebarExtra?: ReactNode;
}

/**
 * One shared shell backing Candidate/Recruiter/Admin dashboards — previously each role had its own
 * independently-built sidebar+header, two of the three almost entirely inline-style-driven, all
 * three relying on Tailwind-shaped classNames (`hidden lg:flex`, `md:hidden`, etc.) that don't
 * exist anywhere in this project's CSS (no Tailwind is installed), so the mobile sidebar drawer
 * silently never worked correctly. This uses the app-sidebar/sidebar-overlay `.open` toggle
 * mechanism that already exists in index.css (correct, just never wired up) instead.
 */
const DashboardShell: React.FC<DashboardShellProps> = ({ navItems, roleLabel, sidebarExtra }) => {
  const { user, logout } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  useProfileName();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (item: DashboardNavItem) =>
    item.end ? location.pathname === item.to : location.pathname === item.to || location.pathname.startsWith(item.to + '/');

  const initials = user ? `${(user.firstName || user.email || '?')[0]}${(user.lastName || '')[0] || ''}`.toUpperCase() : '?';
  const displayName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email : '';

  return (
    <div className="app-layout">
      <header className="app-header">
        <div className="app-header-inner">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="btn btn-ghost btn-icon mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <Link to="/" className="logo">
              <span className="logo-icon"><Briefcase size={16} /></span>
              <span>SnapHire</span>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            <NotificationBell />
            <div className="dropdown desktop-only">
              <button
                type="button"
                className="navbar-user-trigger"
                onClick={() => setUserMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={userMenuOpen}
              >
                <span className="avatar avatar-sm">
                  {user?.avatarUrl ? <img src={user.avatarUrl} alt="" /> : initials}
                </span>
                <span className="navbar-user-meta desktop-only">
                  <span className="navbar-user-name">{displayName}</span>
                  <span className="navbar-user-role">{roleLabel}</span>
                </span>
              </button>
              {userMenuOpen && (
                <div className="dropdown-menu" role="menu">
                  <button type="button" className="dropdown-item dropdown-item-danger" role="menuitem" onClick={handleLogout}>
                    <LogOut size={15} /> Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="app-body">
        <div className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`} onClick={() => setSidebarOpen(false)} />
        <aside className={`app-sidebar ${sidebarOpen ? 'open' : ''} ${collapsed ? 'app-sidebar-collapsed' : ''}`}>
          <button
            type="button"
            className="btn btn-ghost btn-icon sidebar-mobile-close mobile-menu-btn"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>

          <div className="nav-section">
            {!collapsed && <div className="nav-section-title">{roleLabel} Menu</div>}
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`nav-link ${isActive(item) ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
                title={collapsed ? item.label : undefined}
              >
                <item.icon className="nav-icon" />
                {!collapsed && <span className="flex-1">{item.label}</span>}
                {!collapsed && item.badge && (
                  <span className={`nav-badge nav-badge-soft ${item.badgeTone === 'muted' ? 'nav-badge-muted' : ''}`}>{item.badge}</span>
                )}
              </Link>
            ))}
          </div>

          {!collapsed && sidebarExtra}

          <div className="sidebar-footer">
            <button type="button" className="nav-link dropdown-item-danger w-full mobile-only" onClick={handleLogout}>
              <LogOut className="nav-icon" />
              Log out
            </button>
            <button
              type="button"
              className="sidebar-collapse-btn desktop-only"
              onClick={() => setCollapsed((v) => !v)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            </button>
          </div>
        </aside>

        <main className="app-main bg-body">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default DashboardShell;
