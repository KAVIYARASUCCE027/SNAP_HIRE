import React from 'react';
import { Link } from 'react-router-dom';
import { Briefcase } from 'lucide-react';

const footerLinks: Record<string, { label: string; to: string }[]> = {
  'For Candidates': [
    { label: 'Find Jobs', to: '/jobs' },
    { label: 'Resume Match Check', to: '/register' },
    { label: 'Career Resources', to: '/careers' },
    { label: 'Job Alerts', to: '/register' },
  ],
  'For Recruiters': [
    { label: 'Post a Job', to: '/register/recruiter' },
    { label: 'Review Applicants', to: '/register/recruiter' },
    { label: 'ATS Dashboard', to: '/register/recruiter' },
    { label: 'Skills Assessments', to: '/register/recruiter' },
  ],
  Company: [
    { label: 'About Us', to: '/about' },
    { label: 'Companies', to: '/companies' },
    { label: 'How It Works', to: '/how-it-works' },
    { label: 'Contact', to: '/about' },
  ],
  Legal: [
    { label: 'Privacy Policy', to: '/privacy' },
    { label: 'Terms of Service', to: '/terms' },
  ],
};

const Footer: React.FC = () => {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand-col">
            <Link to="/" className="footer-logo">
              <span className="logo-icon"><Briefcase size={16} /></span>
              <span>SnapHire</span>
            </Link>
            <p className="footer-tagline">
              The AI-powered recruitment platform connecting exceptional talent with outstanding opportunities.
            </p>
          </div>

          {Object.entries(footerLinks).map(([title, links]) => (
            <div key={title} className="footer-col">
              <h4 className="footer-col-title">{title}</h4>
              <ul className="footer-link-list">
                {links.map((link) => (
                  <li key={link.label}>
                    <Link to={link.to} className="footer-link">{link.label}</Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="footer-bottom">
          <p className="footer-copyright">© {currentYear} SnapHire. All rights reserved.</p>
          <p className="footer-copyright">AI-Powered Recruitment Platform</p>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
