import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Award, Bell, BookOpen, CalendarDays, ChartNoAxesColumn, CircleHelp, ClipboardList, Factory, Gift, History, LayoutDashboard, LogOut, Menu, Package, PackageCheck, Plus, QrCode, Recycle, Route, Settings, Truck, User, Users, Wallet, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { messageFor } from '../api';
import { useApp } from '../context/AppContext';
import { Brand } from '../pages/Public';

const overview = ['', 'Dashboard', LayoutDashboard];
const profile = ['profile', 'My Profile', User];
const notifications = ['notifications', 'Notifications', Bell];
const scanner = ['scan', 'Scan QR Code', QrCode];
const navigation = {
  customer: [
    overview, ['waste/new', 'Register E-Waste', Plus], ['waste', 'My E-Waste', Package], ['schedule', 'Schedule Pickup', CalendarDays],
    ['pickups', 'My Pickups', Truck], ['tracking', 'Track Waste', Route], ['wallet', 'My Wallet', Wallet], ['rewards', 'Rewards', Gift],
    ['transactions', 'Transaction History', History], ['redemptions', 'My Redemptions', Gift], ['impact', 'Environmental Impact', Recycle],
    ['certificates', 'Certificates', Award], notifications, ['support', 'Support', CircleHelp], profile
  ],
  collector: [
    overview, ['pickups', 'Assigned Pickups', ClipboardList], ['scheduled', 'Scheduled Pickups', CalendarDays], ['active', 'Active Pickups', Truck],
    ['completed', 'Completed Pickups', PackageCheck], scanner, ['deliveries', 'Delivery History', History], notifications, profile
  ],
  recycler: [
    overview, ['incoming', 'Incoming Waste', Truck], ['received', 'Received Waste', PackageCheck], ['queue', 'Recycling Queue', Recycle],
    ['completed', 'Completed Recycling', Package], scanner, ['reports', 'Recycling Reports', ChartNoAxesColumn], ['centre', 'My Recycling Centre', Factory], notifications, profile
  ],
  admin: [
    overview, ['customers', 'Manage Customers', Users], ['collectors', 'Manage Collectors', Truck], ['recyclers', 'Manage Recyclers', Factory],
    ['centres', 'Recycling Centres', Factory], ['categories', 'Waste Categories', Package], ['waste', 'Waste Registrations', PackageCheck],
    ['pickups', 'Pickup Requests', CalendarDays], ['assign', 'Assign Collectors', ClipboardList], ['records', 'Recycling Records', Recycle],
    ['rewards', 'Reward Management', Gift], ['transactions', 'Wallet Transactions', Wallet], ['redemptions', 'Reward Redemptions', History],
    ['reports', 'Reports and Analytics', ChartNoAxesColumn], ['support', 'Support Tickets', CircleHelp], ['feedback', 'Customer Feedback', BookOpen],
    notifications, ['settings', 'Platform Settings', Settings], profile
  ]
};

export function DashboardLayout({ role }) {
  const { user, authLoading, logout, unread, refreshUnread } = useApp();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setOpen(false);
    window.scrollTo(0, 0);
    if (user) refreshUnread();
  }, [location.pathname]);

  if (authLoading) return <div className="empty-state" role="status">Checking your session…</div>;
  if (!user) return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  if (user.role !== role) return <Navigate to={'/app/' + user.role} replace />;

  const base = '/app/' + role;
  const restricted = ['collector', 'recycler'].includes(role) && user.approvalStatus !== 'approved';
  const publicSections = ['', 'profile', 'notifications', 'centre'];
  const page = location.pathname.slice(base.length + 1).split('/')[0];
  const menuItems = restricted ? navigation[role].filter(([path]) => publicSections.includes(path)) : navigation[role];

  async function signOut() {
    try { await logout(); navigate('/login', { replace: true }); }
    catch (error) { toast.error(messageFor(error)); }
  }

  return <div className="dashboard-shell">
    <aside className={'dashboard-sidebar ' + (open ? 'open' : '')}>
      <div className="sidebar-brand"><Brand /><button className="icon-button mobile-toggle" type="button" onClick={() => setOpen(false)} aria-label="Close dashboard navigation"><X size={19} /></button></div>
      <nav aria-label={role + ' dashboard'}>{menuItems.map(([path, label, Icon]) => <NavLink end key={label} className="side-link" to={base + (path ? '/' + path : '')}><Icon size={17} strokeWidth={1.8} /><span>{label}</span>{path === 'notifications' && unread > 0 && <span className="nav-count">{unread}</span>}</NavLink>)}</nav>
      <button type="button" className="side-link sidebar-logout" onClick={signOut}><LogOut size={17} /> Log out</button>
    </aside>
    {open && <button className="sidebar-scrim" type="button" aria-label="Close navigation" onClick={() => setOpen(false)} />}
    <div className="dashboard-main">
      <header className="dashboard-top">
        <button type="button" className="icon-button mobile-toggle" aria-label="Open dashboard navigation" aria-expanded={open} onClick={() => setOpen(true)}><Menu size={21} /></button>
        <span className="role-name">{role === 'admin' ? 'Administrator' : role} workspace</span>
        <div className="dashboard-top-actions">
          <Link to={base + '/notifications'} className="icon-button" aria-label={'Notifications, ' + unread + ' unread'}><Bell size={19} />{unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}</Link>
          <Link to={base + '/profile'} className="user-link">{user.profileImage?.url ? <img className="avatar" src={user.profileImage.url} alt="" /> : <span className="avatar">{user.name.split(' ').slice(0, 2).map(word => word[0]).join('')}</span>}<span>{user.name}</span></Link>
        </div>
      </header>
      <main className="dashboard-content">
        {restricted && <div className="approval-banner"><strong>Account {user.approvalStatus}</strong><p>Operational tools become available after an administrator approves your account.</p>{role === 'recycler' && <Link className="text-link" to={base + '/centre'}>Manage your recycling centre application</Link>}</div>}
        {restricted && (!page || !publicSections.includes(page)) ? null : <Outlet />}
      </main>
    </div>
  </div>;
}
