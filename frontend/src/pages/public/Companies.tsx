import React from 'react';
import { Link } from 'react-router-dom';
import { Building2, ArrowRight } from 'lucide-react';

const Companies: React.FC = () => {
  return (
    <div className="section">
      <div className="container">
        <div className="section-header">
          <h1 className="section-title">Companies hiring on SnapHire</h1>
          <p className="section-subtitle">
            Explore opportunities from growing teams and established enterprises. Browse open roles in the job marketplace.
          </p>
        </div>
        <div className="card empty-state" style={{ maxWidth: 560, margin: '0 auto' }}>
          <Building2 className="empty-state-icon" />
          <div className="empty-state-title">Company directory coming soon</div>
          <div className="empty-state-text">
            We're putting together profiles for every company hiring on SnapHire. In the meantime, you can discover employers through their open roles.
          </div>
          <Link to="/jobs" className="btn btn-primary" style={{ gap: '0.4rem' }}>
            View open roles <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    </div>
  );
};

export default Companies;
