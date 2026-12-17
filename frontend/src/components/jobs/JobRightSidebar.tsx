import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FileText, Bell, ChevronRight } from 'lucide-react';

const TOP_COMPANIES = [
  { name: 'Google', jobs: 146, initial: 'G', color: '#ea4335' },
  { name: 'Microsoft', jobs: 124, initial: 'M', color: '#00a4ef' },
  { name: 'Amazon', jobs: 98, initial: 'a', color: '#ff9900' },
  { name: 'Deloitte', jobs: 76, initial: 'D', color: '#86bc25' },
  { name: 'Wipro', jobs: 54, initial: 'W', color: '#0033a0' },
];

const JobRightSidebar: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="space-y-6">
      <div className="job-sidebar-card job-sidebar-card-violet text-center">
        <div className="job-sidebar-icon-circle"><FileText size={24} /></div>
        <h3 className="font-bold text-lg mb-2" style={{ color: '#312e81' }}>Upload your resume</h3>
        <p className="text-sm mb-6" style={{ color: '#4f46e5', lineHeight: 1.4 }}>Get better job matches and stand out to recruiters</p>
        <button type="button" onClick={() => navigate('/candidate/resumes')} className="btn btn-outline w-full mb-3">Upload Resume</button>
        <p className="text-xs" style={{ color: '#6b7280' }}>We'll match you with the best jobs</p>
      </div>

      <div className="card">
        <div className="dashboard-panel-header">
          <h3 className="font-bold text-lg">AI Match Score</h3>
          <span className="badge badge-primary">New</span>
        </div>
        <div className="flex gap-6 items-center">
          <div className="resume-gauge" style={{ width: '5rem', height: '5rem', ['--gauge-pct' as any]: '78%' }}>
            <span className="resume-gauge-inner font-bold text-lg text-success-600">78%</span>
          </div>
          <div>
            <div className="font-semibold text-success-600 mb-1">Good Match</div>
            <p className="text-xs text-muted" style={{ lineHeight: 1.5 }}>Complete your profile and skills to get better matches</p>
          </div>
        </div>
        <div className="text-center mt-6">
          <Link to="/candidate/profile" className="text-sm font-semibold text-primary-600 inline-flex items-center gap-1">
            Improve Profile <ChevronRight size={14} />
          </Link>
        </div>
      </div>

      <div className="card">
        <div className="dashboard-panel-header">
          <h3 className="font-bold text-lg">Top Companies Hiring</h3>
          <Link to="/companies" className="text-xs font-semibold text-primary-600">View all</Link>
        </div>
        <div className="space-y-4">
          {TOP_COMPANIES.map((company) => (
            <div key={company.name} className="flex items-center gap-4">
              <div className="job-sidebar-company-initial" style={{ color: company.color }}>{company.initial}</div>
              <div className="flex-1">
                <div className="font-semibold text-sm">{company.name}</div>
                <div className="text-xs text-muted">{company.jobs} jobs</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="job-sidebar-card flex flex-col">
        <h3 className="font-bold text-lg mb-2">Job Alerts</h3>
        <p className="text-sm text-secondary mb-6" style={{ lineHeight: 1.5, flex: 1 }}>Create job alerts and never miss an opportunity</p>
        <div className="flex items-center justify-between">
          <Link to="/candidate/notifications" className="btn btn-outline btn-sm"><Bell size={16} /> Create Alert</Link>
          <div className="job-sidebar-icon-circle" style={{ width: '3rem', height: '3rem', margin: 0 }}><Bell size={22} /></div>
        </div>
      </div>
    </div>
  );
};

export default JobRightSidebar;
