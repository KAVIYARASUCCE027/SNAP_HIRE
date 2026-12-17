import React from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, FileText, Sparkles, Briefcase } from 'lucide-react';

const Careers: React.FC = () => {
  const resources = [
    { icon: FileText, title: 'Resume tips', text: 'Check your resume against any job to see the skills you match, the gaps, and what to improve.', to: '/register/candidate' },
    { icon: Sparkles, title: 'Personalized recommendations', text: 'Create a candidate account to get job recommendations based on your skills and tips to strengthen your profile.', to: '/register/candidate' },
    { icon: Briefcase, title: 'Job search playbook', text: 'Filter by location, job type, work mode, and skills to find roles that fit.', to: '/jobs' },
    { icon: BookOpen, title: 'Interview readiness', text: 'Track upcoming interviews and prepare with structured status updates.', to: '/register/candidate' },
  ];

  return (
    <div className="section">
      <div className="container">
        <div className="section-header">
          <h1 className="section-title">Career Resources</h1>
          <p className="section-subtitle">
            Practical guidance to help you search smarter, apply faster, and grow with SnapHire.
          </p>
        </div>
        <div className="lp-features-grid">
          {resources.map((r) => (
            <Link key={r.title} to={r.to} className="lp-feature-card" style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="lp-feature-icon tone-purple"><r.icon size={22} /></div>
              <h3>{r.title}</h3>
              <p>{r.text}</p>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
};

export default Careers;
