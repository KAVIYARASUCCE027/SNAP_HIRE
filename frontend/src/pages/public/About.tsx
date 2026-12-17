import React from 'react';
import { Link } from 'react-router-dom';
import { Target, Users, Sparkles, Shield } from 'lucide-react';

const About: React.FC = () => {
  const values = [
    { icon: Target, title: 'Transparent Matching', text: 'Clear match scores that show exactly why a resume fits a role.' },
    { icon: Users, title: 'People First', text: 'Built for candidates, recruiters, and hiring teams alike.' },
    { icon: Sparkles, title: 'Smarter Job Search', text: 'Resume match checks, profile tips, and job recommendations based on your skills.' },
    { icon: Shield, title: 'Trusted Platform', text: 'Secure authentication and role-based access throughout.' },
  ];

  return (
    <div className="section">
      <div className="container" style={{ maxWidth: 900 }}>
        <p className="lp-eyebrow">ABOUT US</p>
        <h1 className="mb-4">Building the future of hiring</h1>
        <p className="text-muted mb-10" style={{ fontSize: '1.0625rem', lineHeight: 1.7 }}>
          SnapHire is an AI-powered recruitment platform that helps candidates discover meaningful
          opportunities and helps employers hire top talent faster — with tools for resumes, applications,
          interviews, and real-time notifications.
        </p>
        <div className="lp-features-grid mb-10">
          {values.map((v) => (
            <div key={v.title} className="lp-feature-card">
              <div className="lp-feature-icon tone-indigo"><v.icon size={22} /></div>
              <h3>{v.title}</h3>
              <p>{v.text}</p>
            </div>
          ))}
        </div>
        <div className="flex gap-3 flex-wrap">
          <Link to="/register" className="btn btn-primary btn-lg">Join SnapHire</Link>
          <Link to="/jobs" className="btn btn-outline btn-lg">Browse Jobs</Link>
        </div>
      </div>
    </div>
  );
};

export default About;
