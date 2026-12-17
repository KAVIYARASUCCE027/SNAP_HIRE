import React from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard, Search, FileText, Bookmark,
  UserCircle, Calendar, Sparkles, ArrowRight, ClipboardCheck, FileUser,
} from 'lucide-react';
import DashboardShell, { type DashboardNavItem } from '../components/layout/DashboardShell';

const navItems: DashboardNavItem[] = [
  { to: '/candidate/dashboard', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/candidate/jobs', icon: Search, label: 'Find Jobs' },
  { to: '/candidate/applications', icon: FileText, label: 'My Applications' },
  { to: '/candidate/saved-jobs', icon: Bookmark, label: 'Saved Jobs' },
  { to: '/candidate/resumes', icon: FileUser, label: 'My Resume' },
  { to: '/candidate/ai', icon: Sparkles, label: 'AI Career Assistant', badge: 'New' },
  { to: '/candidate/assessments', icon: ClipboardCheck, label: 'Assessments' },
  { to: '/candidate/interviews', icon: Calendar, label: 'Interviews' },
  { to: '/candidate/profile', icon: UserCircle, label: 'Profile' },
];

const AiPromoCard = () => (
  <div className="sidebar-promo-card">
    <h4 className="sidebar-promo-title">Resume Match Check</h4>
    <p className="sidebar-promo-text">See how well your resume fits a job and get specific suggestions to strengthen it.</p>
    <Link to="/candidate/ai" className="sidebar-promo-btn">
      Analyze Resume <ArrowRight size={12} />
    </Link>
  </div>
);

const CandidateLayout: React.FC = () => (
  <DashboardShell navItems={navItems} roleLabel="Candidate" sidebarExtra={<AiPromoCard />} />
);

export default CandidateLayout;
