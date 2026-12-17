import React, { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, type LucideIcon } from 'lucide-react';

export interface AuthPerk {
  icon: LucideIcon;
  title: string;
  text: string;
}

interface AuthLayoutProps {
  eyebrow: string;
  heading: string;
  subheading: ReactNode;
  illustration: string;
  infoCard?: ReactNode;
  perks?: AuthPerk[];
  rightPanelTopLink: ReactNode;
  formTitle: string;
  formSubtitle: string;
  children: ReactNode;
}

/**
 * Shared two-panel shell for every auth screen (Login, LoginRecruiter, RegisterCandidate,
 * RegisterRecruiter) — previously each of the 4 pages independently hand-built this exact same
 * layout with its own ~250 lines of inline styles, so the four had already started drifting apart
 * in spacing/sizing despite being meant to look identical. Only the form itself (children) and a
 * handful of per-role bits (illustration, perks, info card) differ now.
 */
const AuthLayout: React.FC<AuthLayoutProps> = ({
  eyebrow, heading, subheading, illustration, infoCard, perks, rightPanelTopLink, formTitle, formSubtitle, children,
}) => {
  return (
    <div className="auth-layout">
      <div className="auth-left-panel">
        <Link to="/" className="logo auth-logo">
          <span className="logo-icon"><Briefcase size={20} strokeWidth={2.5} /></span>
          SnapHire
        </Link>

        <div className="auth-left-content">
          <p className="auth-eyebrow">{eyebrow}</p>
          <h1 className="auth-heading">{heading}</h1>
          <p className="auth-subheading">{subheading}</p>

          {infoCard}

          {perks && (
            <div className="auth-perks-grid">
              {perks.map((perk) => (
                <div key={perk.title} className="auth-perk">
                  <perk.icon size={20} className="auth-perk-icon" />
                  <h4 className="auth-perk-title">{perk.title}</h4>
                  <p className="auth-perk-text">{perk.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="auth-illustration-wrap">
          <img src={illustration} alt="" className="auth-illustration" />
        </div>
      </div>

      <div className="auth-right-panel">
        <div className="auth-right-top">{rightPanelTopLink}</div>

        <div className="auth-form-wrap">
          <h2 className="auth-form-title">{formTitle}</h2>
          <p className="auth-form-subtitle">{formSubtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
};

export default AuthLayout;
