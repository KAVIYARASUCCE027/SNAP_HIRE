import React from 'react';
import { Users, Briefcase, FileText, Calendar, AlertCircle } from 'lucide-react';

const AdminDashboard: React.FC = () => {
  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold">Admin Dashboard</h1>
          <p className="text-muted">Platform overview and management.</p>
        </div>
      </div>

      <div className="alert alert-warning mb-6">
        <AlertCircle size={20} className="shrink-0 mt-0.5" />
        <div>
          <strong>Admin tools are on the way</strong>
          <p>
            Platform-wide metrics and management tools are still being built. This page will show live
            figures for users, jobs, applications, and interviews as soon as they're available.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="stat-card">
          <div className="stat-card-icon bg-primary-50 text-primary-600">
            <Users size={24} />
          </div>
          <div className="stat-card-value text-light">—</div>
          <div className="stat-card-label">Total Users</div>
        </div>
        
        <div className="stat-card">
          <div className="stat-card-icon bg-success-50 text-success-600">
            <Briefcase size={24} />
          </div>
          <div className="stat-card-value text-light">—</div>
          <div className="stat-card-label">Active Jobs</div>
        </div>
        
        <div className="stat-card">
          <div className="stat-card-icon bg-warning-50 text-warning-600">
            <FileText size={24} />
          </div>
          <div className="stat-card-value text-light">—</div>
          <div className="stat-card-label">Applications</div>
        </div>
        
        <div className="stat-card">
          <div className="stat-card-icon bg-info-50 text-info-600">
            <Calendar size={24} />
          </div>
          <div className="stat-card-value text-light">—</div>
          <div className="stat-card-label">Interviews Scheduled</div>
        </div>
      </div>

      <div className="card p-8 text-center text-muted">
        <p>Detailed reports and metric tables will appear here once admin reporting is available.</p>
      </div>
    </div>
  );
};

export default AdminDashboard;
