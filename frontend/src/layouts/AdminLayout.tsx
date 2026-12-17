import React from 'react';
import {
  LayoutDashboard, Users, UserCheck, Briefcase, Building2, FileText, Calendar, BarChart, Settings,
} from 'lucide-react';
import DashboardShell, { type DashboardNavItem } from '../components/layout/DashboardShell';

const navItems: DashboardNavItem[] = [
  { to: '/admin/dashboard', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/admin/users', icon: Users, label: 'Users', badge: 'Soon', badgeTone: 'muted' },
  { to: '/admin/candidates', icon: UserCheck, label: 'Candidates', badge: 'Soon', badgeTone: 'muted' },
  { to: '/admin/recruiters', icon: Building2, label: 'Recruiters', badge: 'Soon', badgeTone: 'muted' },
  { to: '/admin/jobs', icon: Briefcase, label: 'Jobs', badge: 'Soon', badgeTone: 'muted' },
  { to: '/admin/applications', icon: FileText, label: 'Applications', badge: 'Soon', badgeTone: 'muted' },
  { to: '/admin/interviews', icon: Calendar, label: 'Interviews', badge: 'Soon', badgeTone: 'muted' },
  { to: '/admin/reports', icon: BarChart, label: 'Reports', badge: 'Soon', badgeTone: 'muted' },
  { to: '/admin/settings', icon: Settings, label: 'Settings', badge: 'Soon', badgeTone: 'muted' },
];

const AdminLayout: React.FC = () => (
  <DashboardShell navItems={navItems} roleLabel="Administrator" />
);

export default AdminLayout;
