'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  Moon,
  Network,
  Plane,
  Receipt,
  Search,
  ShieldCheck,
  Sun,
  Target,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useTheme } from '../ThemeProvider';
import { toast } from '../CustomToast';
import { ConfirmDialog, DropdownMenu, StatusBadge } from '../ui';
import { getNavGroupsForPortal } from '../../lib/navigation';

const ICON_MAP = {
  Award,
  CalendarDays,
  Clock,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  MapPin,
  Network,
  Plane,
  Receipt,
  ShieldCheck,
  Target,
  User,
  Users,
  Wallet,
};

const ADMIN_ROLES = ['HR_ADMIN', 'FINANCE_ADMIN', 'IT_ADMIN', 'SUPER_ADMIN'];

export default function PortalShell({ portalType = 'employee', user, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteSearch, setRemoteSearch] = useState({ employees: [], tickets: [], loading: false });
  const searchInputRef = useRef(null);
  const [dbConnected, setDbConnected] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const navGroups = useMemo(
    () => getNavGroupsForPortal(portalType, user?.role),
    [portalType, user?.role]
  );

  const allNavItems = useMemo(
    () => navGroups.flatMap((group) => group.items),
    [navGroups]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allNavItems.filter((item) => item.label.toLowerCase().includes(q)).slice(0, 6);
  }, [allNavItems, searchQuery]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteSearch({ employees: [], tickets: [], loading: false });
      return;
    }
    let active = true;
    setRemoteSearch((prev) => ({ ...prev, loading: true }));
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (active && res.ok) {
          setRemoteSearch({
            employees: data.employees || [],
            tickets: data.tickets || [],
            loading: false,
          });
        } else if (active) {
          setRemoteSearch({ employees: [], tickets: [], loading: false });
        }
      } catch {
        if (active) setRemoteSearch({ employees: [], tickets: [], loading: false });
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  useEffect(() => {
    let active = true;

    async function loadMeta() {
      try {
        const [healthRes, notifRes] = await Promise.all([
          fetch('/api/health', { cache: 'no-store' }),
          fetch('/api/notifications', { cache: 'no-store' }),
        ]);

        if (active && healthRes.ok) {
          const health = await healthRes.json();
          setDbConnected(Boolean(health.dbConnected));
        }

        if (active && notifRes.ok) {
          const notifData = await notifRes.json();
          setNotifications(notifData.notifications || []);
          setUnreadCount(notifData.unreadCount || 0);
        }
      } catch {
        if (active) setDbConnected(false);
      }
    }

    loadMeta();
    return () => {
      active = false;
    };
  }, [pathname]);

  async function handleMarkRead(id) {
    try {
      const res = await fetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      if (res.ok) {
        setNotifications((prev) =>
          prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
        );
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch {
      // ignore
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      toast.success('Signed out securely.', 'Logged Out');
      router.push('/');
    } catch {
      toast.error('Failed to sign out.');
    } finally {
      setLoggingOut(false);
      setLogoutOpen(false);
    }
  }

  function toggleGroup(groupId) {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }

  const initials = String(user?.name || 'E')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const canAccessAdmin = ADMIN_ROLES.includes(user?.role);

  return (
    <div className="portal-layout">
      <div
        className={`sidebar-backdrop ${mobileOpen ? 'sidebar-backdrop-open' : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`portal-sidebar ${mobileOpen ? 'portal-sidebar-open' : ''}`}
        aria-label={portalType === 'admin' ? 'Admin navigation' : 'Employee navigation'}
      >
        <div className="sidebar-header">
          <Link
            href={portalType === 'admin' ? '/admin/dashboard' : '/employee/dashboard'}
            className="sidebar-brand"
          >
            <div className={`sidebar-logo ${portalType === 'admin' ? 'sidebar-logo-admin' : ''}`}>
              <Building2 size={18} />
            </div>
            <div className="sidebar-brand-text">
              <span className="sidebar-brand-title">Enterprise HRMS</span>
              <span className="sidebar-brand-sub">
                {portalType === 'admin' ? 'Admin Portal' : 'Employee Portal'}
              </span>
            </div>
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-icon mobile-menu-btn"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-scroll">
          {navGroups.map((group) => {
            const isCollapsed = Boolean(collapsedGroups[group.id]);
            return (
              <div key={group.id} className="sidebar-group">
                <button
                  type="button"
                  className="sidebar-group-toggle"
                  onClick={() => toggleGroup(group.id)}
                  aria-expanded={!isCollapsed}
                >
                  <span>{group.label}</span>
                  {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                </button>

                {!isCollapsed && (
                  <div className="sidebar-items">
                    {group.items.map((item) => {
                      const Icon = ICON_MAP[item.icon] || LayoutDashboard;
                      const isActive =
                        pathname === item.href ||
                        (item.href !== '/employee/dashboard' &&
                          item.href !== '/admin/dashboard' &&
                          pathname.startsWith(item.href));

                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={`sidebar-link ${isActive ? 'sidebar-link-active' : ''}`}
                        >
                          <Icon size={16} aria-hidden="true" />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          {canAccessAdmin && (
            <Link
              href={portalType === 'admin' ? '/employee/dashboard' : '/admin/dashboard'}
              className="btn btn-secondary btn-sm btn-full"
            >
              <ArrowLeftRight size={14} />
              {portalType === 'admin' ? 'Employee Portal' : 'Admin Portal'}
            </Link>
          )}
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
            Signed in as <strong>{user?.role}</strong>
          </div>
        </div>
      </aside>

      <div className="portal-main-wrap">
        <header className="portal-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-icon mobile-menu-btn"
              aria-label="Open menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={19} />
            </button>

            <div className="topbar-search" style={{ position: 'relative' }}>
              <Search size={15} className="topbar-search-icon" aria-hidden="true" />
              <input
                ref={searchInputRef}
                type="search"
                className="ds-input"
                placeholder="Search pages, people, tickets (Ctrl+K)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Global quick search"
              />
              {searchQuery.trim().length > 0 && (
                <div className="ds-dropdown-menu" style={{ left: 0, right: 0, maxHeight: '360px', overflowY: 'auto' }}>
                  {searchResults.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="ds-dropdown-item"
                      onClick={() => setSearchQuery('')}
                    >
                      <span>{item.label}</span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>Page</span>
                    </Link>
                  ))}
                  {remoteSearch.employees.map((emp) => (
                    <Link
                      key={`emp-${emp.id}`}
                      href="/employee/directory"
                      className="ds-dropdown-item"
                      onClick={() => setSearchQuery('')}
                    >
                      <span>{emp.name} ({emp.employeeId})</span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>{emp.department}</span>
                    </Link>
                  ))}
                  {remoteSearch.tickets.map((t) => (
                    <Link
                      key={`tkt-${t.id}`}
                      href={portalType === 'admin' ? '/admin/tickets' : '/employee/service-desk'}
                      className="ds-dropdown-item"
                      onClick={() => setSearchQuery('')}
                    >
                      <span>{t.ticketNumber}: {t.subject}</span>
                      <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginLeft: 'auto' }}>{t.status}</span>
                    </Link>
                  ))}
                  {remoteSearch.loading && (
                    <div className="ds-dropdown-item" style={{ color: 'var(--text-muted)' }}>Searching...</div>
                  )}
                  {!remoteSearch.loading &&
                    searchResults.length === 0 &&
                    remoteSearch.employees.length === 0 &&
                    remoteSearch.tickets.length === 0 && (
                      <div className="ds-dropdown-item" style={{ color: 'var(--text-muted)' }}>No matching results</div>
                    )}
                </div>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <StatusBadge
              variant={dbConnected === true ? 'success' : dbConnected === false ? 'danger' : 'warning'}
              dot
            >
              {dbConnected === true ? 'Connected' : dbConnected === false ? 'Disconnected' : 'Checking...'}
            </StatusBadge>

            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              onClick={toggleTheme}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <DropdownMenu
              trigger={
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  aria-label="Notifications"
                  style={{ position: 'relative' }}
                >
                  <Bell size={17} />
                  {unreadCount > 0 && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '4px',
                        right: '4px',
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        background: 'var(--danger)',
                      }}
                    />
                  )}
                </button>
              }
            >
              <div style={{ padding: '0.45rem 0.7rem', fontWeight: 700, fontSize: '0.82rem' }}>
                Notifications ({unreadCount} unread)
              </div>
              <div className="ds-dropdown-divider" />
              {notifications.length === 0 ? (
                <div style={{ padding: '0.75rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No notifications yet.
                </div>
              ) : (
                notifications.slice(0, 5).map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    className="ds-dropdown-item"
                    style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.15rem' }}
                    onClick={() => !n.isRead && handleMarkRead(n.id)}
                  >
                    <span style={{ fontWeight: n.isRead ? 500 : 700 }}>{n.title}</span>
                    <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{n.message}</span>
                  </button>
                ))
              )}
            </DropdownMenu>

            <DropdownMenu
              trigger={
                <button type="button" className="btn btn-secondary btn-sm">
                  <span
                    style={{
                      width: '22px',
                      height: '22px',
                      borderRadius: '50%',
                      background: 'var(--brand-primary)',
                      color: '#fff',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.7rem',
                      fontWeight: 700,
                    }}
                  >
                    {initials}
                  </span>
                  <span>{user?.name}</span>
                  <ChevronDown size={14} />
                </button>
              }
            >
              <div style={{ padding: '0.45rem 0.7rem' }}>
                <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>{user?.name}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {user?.employeeId} • {user?.role}
                </div>
              </div>
              <div className="ds-dropdown-divider" />
              <Link href="/employee/profile" className="ds-dropdown-item">
                <User size={15} />
                My Profile
              </Link>
              {canAccessAdmin && (
                <Link
                  href={portalType === 'admin' ? '/employee/dashboard' : '/admin/dashboard'}
                  className="ds-dropdown-item"
                >
                  <ArrowLeftRight size={15} />
                  {portalType === 'admin' ? 'Employee Portal' : 'Admin Portal'}
                </Link>
              )}
              <div className="ds-dropdown-divider" />
              <button
                type="button"
                className="ds-dropdown-item"
                style={{ color: 'var(--danger-text)' }}
                onClick={() => setLogoutOpen(true)}
              >
                <LogOut size={15} />
                Logout
              </button>
            </DropdownMenu>
          </div>
        </header>

        <main className="portal-content">{children}</main>
      </div>

      <ConfirmDialog
        open={logoutOpen}
        title="Sign Out"
        message="Are you sure you want to sign out of your current session?"
        confirmLabel="Logout"
        variant="danger"
        loading={loggingOut}
        onConfirm={handleLogout}
        onCancel={() => setLogoutOpen(false)}
      />
    </div>
  );
}
