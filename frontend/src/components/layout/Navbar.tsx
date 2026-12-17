import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, Briefcase, ChevronDown, Moon, Sun, Search, LayoutDashboard, LogOut } from 'lucide-react';
import useAuthStore from '../../store/authStore';
import { useProfileName } from '../../hooks/useProfileName';
import NotificationBell from '../notifications/NotificationBell';

const THEME_STORAGE_KEY = 'snaphire-theme';

const Navbar: React.FC = () => {
  const { user, isAuthenticated, logout } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [query, setQuery] = useState('');
  const [darkMode, setDarkMode] = useState(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('theme-dark')
  );
  const userMenuRef = useRef<HTMLDivElement>(null);
  useProfileName();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleTheme = () => {
    const next = !darkMode;
    setDarkMode(next);
    document.documentElement.classList.toggle('theme-dark', next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next ? 'dark' : 'light');
    } catch { /* localStorage unavailable — theme just won't persist across visits */ }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/jobs?keyword=${encodeURIComponent(trimmed)}` : '/jobs');
  };

  const handleLogout = () => {
    logout();
    setUserMenuOpen(false);
    navigate('/');
  };

  const getDashboardLink = () => {
    if (!user) return '/';
    if (user.role === 'CANDIDATE') return '/candidate/dashboard';
    if (user.role === 'RECRUITER') return '/recruiter/dashboard';
    return '/admin/dashboard';
  };

  const navLinks = [
    { to: '/jobs', label: 'Find Jobs' },
    { to: '/companies', label: 'Companies' },
    { to: '/careers', label: 'Career Resources' },
    { to: '/register/recruiter', label: 'For Employers' },
    { to: '/about', label: 'About Us' },
  ];

  const displayName = user ? `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email : '';
  const initials = user
    ? `${(user.firstName || user.email || '?')[0]}${(user.lastName || '')[0] || ''}`.toUpperCase()
    : '';

  return (
    <header className={`app-header landing-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div className="app-header-inner container flex items-center justify-between gap-6">

        {/* Left: Brand Logo & Navigation */}
        <div className="flex items-center gap-8">
          <Link to="/" className="logo flex items-center gap-2" aria-label="SnapHire home">
            <span className="logo-icon">
              <Briefcase size={18} />
            </span>
            <span>SnapHire</span>
          </Link>

          <nav className="landing-nav desktop-only" aria-label="Primary">
            {navLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className={`landing-nav-link ${
                  location.pathname === link.to || (link.to === '/jobs' && location.pathname.startsWith('/jobs'))
                    ? 'active'
                    : ''
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Center: Search */}
        <form onSubmit={handleSearchSubmit} className="navbar-search desktop-only" role="search">
          <Search size={14} className="navbar-search-icon" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search jobs, skills, or companies…"
            className="navbar-search-input"
            aria-label="Search jobs"
          />
        </form>

        {/* Right: Actions */}
        <div className="landing-header-actions">
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={toggleTheme}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? <Sun size={16} /> : <Moon size={16} />}
          </button>

          {isAuthenticated ? (
            <>
              <NotificationBell />

              <div className="dropdown desktop-only" ref={userMenuRef}>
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
                    <span className="navbar-user-role">{user?.role?.toLowerCase()}</span>
                  </span>
                  <ChevronDown size={14} className="text-muted desktop-only" />
                </button>
                {userMenuOpen && (
                  <div className="dropdown-menu" role="menu">
                    <Link to={getDashboardLink()} className="dropdown-item" role="menuitem" onClick={() => setUserMenuOpen(false)}>
                      <LayoutDashboard size={15} /> Dashboard
                    </Link>
                    <div className="dropdown-divider" />
                    <button type="button" className="dropdown-item dropdown-item-danger" role="menuitem" onClick={handleLogout}>
                      <LogOut size={15} /> Log out
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <Link to="/login" className="landing-login-link desktop-only">Log in</Link>
              <Link to="/register" className="btn btn-primary btn-sm landing-signup-btn desktop-only">Sign up</Link>
            </>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-icon mobile-menu-btn"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="landing-mobile-menu" role="navigation" aria-label="Mobile">
          <form onSubmit={handleSearchSubmit} className="navbar-search navbar-search-mobile" role="search">
            <Search size={14} className="navbar-search-icon" aria-hidden />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search jobs…"
              className="navbar-search-input"
              aria-label="Search jobs"
            />
          </form>
          {navLinks.map((link) => (
            <Link key={link.to} to={link.to} className="landing-mobile-link" onClick={() => setMobileOpen(false)}>
              {link.label}
            </Link>
          ))}
          {isAuthenticated ? (
            <>
              <Link to={getDashboardLink()} className="landing-mobile-link" onClick={() => setMobileOpen(false)}>Dashboard</Link>
              <button type="button" className="landing-mobile-link navbar-mobile-logout" onClick={handleLogout}>Log out</button>
            </>
          ) : (
            <div className="landing-mobile-auth">
              <Link to="/login" className="btn btn-outline" onClick={() => setMobileOpen(false)}>Log in</Link>
              <Link to="/register" className="btn btn-primary" onClick={() => setMobileOpen(false)}>Sign up</Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
};

export default Navbar;
