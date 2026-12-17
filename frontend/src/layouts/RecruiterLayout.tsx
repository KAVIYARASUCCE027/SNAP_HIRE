import React from 'react';
import {
  LayoutDashboard, Briefcase, Users, ClipboardList, Calendar, Search,
  MessageSquare, BarChart2, Building2, CreditCard, Settings,
} from 'lucide-react';
import DashboardShell, { type DashboardNavItem } from '../components/layout/DashboardShell';

// Note: '/recruiter/candidates' is intentionally not a separate nav entry — it routes to the exact
// same RecruiterApplications component as '/recruiter/applications' (confirmed in App.tsx), so a
// second nav item would just be a second link to an indistinguishable page.
const navItems: DashboardNavItem[] = [
  { to: '/recruiter/dashboard', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/recruiter/jobs', icon: Briefcase, label: 'Job Postings' },
  { to: '/recruiter/applications', icon: Users, label: 'Applications' },
  { to: '/recruiter/assessments', icon: ClipboardList, label: 'Assessments' },
  { to: '/recruiter/interviews', icon: Calendar, label: 'Interviews' },
  { to: '/recruiter/talent-search', icon: Search, label: 'Talent Search', badge: 'Soon', badgeTone: 'muted' },
  { to: '/recruiter/messages', icon: MessageSquare, label: 'Messages', badge: 'Soon', badgeTone: 'muted' },
  { to: '/recruiter/analytics', icon: BarChart2, label: 'Analytics', badge: 'Soon', badgeTone: 'muted' },
  { to: '/recruiter/company', icon: Building2, label: 'Company Profile', badge: 'Soon', badgeTone: 'muted' },
  { to: '/recruiter/billing', icon: CreditCard, label: 'Billing & Plans', badge: 'Soon', badgeTone: 'muted' },
  { to: '/recruiter/settings', icon: Settings, label: 'Settings', badge: 'Soon', badgeTone: 'muted' },
];

const RecruiterLayout: React.FC = () => (
  <DashboardShell navItems={navItems} roleLabel="Recruiter" />
);

export default RecruiterLayout;
