import React, { useEffect, useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search, MapPin, Briefcase, Building2, Award, ClipboardCheck,
  Brain, FileText, Send, Bell, CalendarCheck, Sparkles,
  CheckCircle2, ArrowRight, User
} from 'lucide-react';
import useAuthStore from '../store/authStore';
import { jobService } from '../api/jobService';
import CompanyLogo from '../components/jobs/CompanyLogo';

/** Live marketplace figures for the landing page, from the public job search. */
interface MarketSnapshot {
  activeJobs: number;
  /** Companies with open roles, most openings first. */
  companies: string[];
  /** True when there are more open roles than were scanned for companies (counts become "N+"). */
  partial: boolean;
}

const POPULAR_SEARCHES = [
  'Software Engineer',
  'Java Developer',
  'React',
  'Data Scientist',
  'Product Manager',
];

// What the platform offers, stated as fact — the job and company counts beside these are live.
const PLATFORM_FACTS = [
  { value: 'Explainable', label: 'Match Scores', icon: Award, color: 'stat-orange' },
  { value: 'Real-time', label: 'Application Updates', icon: Bell, color: 'stat-green' },
  { value: 'Proctored', label: 'Skills Assessments', icon: ClipboardCheck, color: 'stat-pink' },
];

const FEATURES = [
  {
    icon: Brain,
    title: 'Skill-Based Matching',
    text: 'Job recommendations ranked by how closely each role\'s required skills match yours.',
    tone: 'purple',
  },
  {
    icon: FileText,
    title: 'Resume Match Check',
    text: 'See how well your resume fits a job, with a clear breakdown and specific suggestions.',
    tone: 'green',
  },
  {
    icon: Send,
    title: 'Easy Applications',
    text: 'Apply in a few steps with the resume of your choice and an optional cover letter.',
    tone: 'blue',
  },
  {
    icon: Bell,
    title: 'Real-time Updates',
    text: 'Get instant notifications on applications and interviews.',
    tone: 'orange',
  },
  {
    icon: CalendarCheck,
    title: 'Interview Management',
    text: 'Schedule, reschedule and manage all your interviews in one place.',
    tone: 'indigo',
  },
  {
    icon: Sparkles,
    title: 'Profile Insights',
    text: 'See how complete your profile is and get specific tips on what to add next.',
    tone: 'pink',
  },
];

const EMPLOYER_POINTS = [
  'Automatic ATS scoring of every applicant',
  'Advanced applicant tracking',
  'Interview scheduling & management',
  'Hiring dashboard with pipeline charts',
  'Publish job postings in minutes',
  'Skills assessments with live proctoring',
];

const TESTIMONIALS = [
  {
    text: 'SnapHire helped me find a job that truly matches my skills. The AI recommendations were spot on!',
    name: 'Priya Sharma',
    role: 'Software Engineer',
    initials: 'PS',
  },
  {
    text: 'The platform is easy to use and the application process is so simple. Got interviews within a week!',
    name: 'Rahul Verma',
    role: 'Product Manager',
    initials: 'RV',
  },
  {
    text: 'As a recruiter, this platform has streamlined our hiring process significantly. Highly recommended!',
    name: 'Vikram Malhotra',
    role: 'HR Manager, TechCorp',
    initials: 'VM',
  },
];

const Home: React.FC = () => {
  const { isAuthenticated, user } = useAuthStore();
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState('');
  const [location, setLocation] = useState('');
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [marketFailed, setMarketFailed] = useState(false);

  // Real numbers instead of invented ones ("25K+ jobs", "4.8/5 rating"): open roles and the
  // companies behind them, from the same public search the job marketplace uses.
  useEffect(() => {
    let cancelled = false;
    jobService.search({ page: 0, size: 100, status: 'PUBLISHED' })
      .then((page) => {
        if (cancelled) return;
        const openings = new Map<string, number>();
        (page.content || []).forEach((job) => {
          const company = job.companyName?.trim();
          if (company && company !== 'Company') openings.set(company, (openings.get(company) ?? 0) + 1);
        });
        setMarket({
          activeJobs: page.totalElements ?? 0,
          companies: [...openings.entries()].sort((a, b) => b[1] - a[1]).map(([company]) => company),
          partial: (page.totalElements ?? 0) > (page.content?.length ?? 0),
        });
      })
      .catch(() => { if (!cancelled) setMarketFailed(true); });
    return () => { cancelled = true; };
  }, []);

  const companyCount = market ? `${market.companies.length}${market.partial ? '+' : ''}` : '—';
  const liveValue = (value: string) =>
    market || marketFailed
      ? value
      : <span className="skeleton" style={{ display: 'inline-block', width: '2.5rem', height: '1.1rem' }} />;
  const stats = [
    { value: liveValue(market ? market.activeJobs.toLocaleString() : '—'), label: 'Active Jobs', icon: Briefcase, color: 'stat-blue' },
    { value: liveValue(companyCount), label: 'Companies Hiring', icon: Building2, color: 'stat-purple' },
    ...PLATFORM_FACTS,
  ];

  const handleSelectWorkspace = (role: 'CANDIDATE' | 'RECRUITER') => {
    if (role === 'CANDIDATE') {
      navigate('/login');
    } else {
      navigate('/login/recruiter');
    }
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (keyword.trim()) params.set('keyword', keyword.trim());
    if (location.trim()) params.set('location', location.trim());
    const target = isAuthenticated && user?.role === 'CANDIDATE'
      ? `/candidate/jobs?${params.toString()}`
      : `/jobs?${params.toString()}`;
    navigate(target);
  };

  const handlePostJob = () => {
    if (isAuthenticated && user?.role === 'RECRUITER') {
      navigate('/recruiter/jobs/new');
    } else if (isAuthenticated && user?.role === 'CANDIDATE') {
      navigate('/register/recruiter');
    } else {
      navigate('/login', { state: { from: { pathname: '/recruiter/jobs/new' }, intent: 'recruiter' } });
    }
  };

  const viewAllJobsPath = useMemo(
    () => (isAuthenticated && user?.role === 'CANDIDATE' ? '/candidate/jobs' : '/jobs'),
    [isAuthenticated, user?.role]
  );

  return (
    <div className="landing-page">
      {/* ===== HERO ===== */}
      <section className="lp-hero">
        <div className="container lp-hero-grid">
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">FIND YOUR NEXT OPPORTUNITY</p>
            <h1 className="lp-hero-title">
              Find the <span className="lp-gradient-text">right job.</span>
              <br />
              Build the <span className="lp-gradient-text">right future.</span>
            </h1>
            <p className="lp-hero-subtitle">
              Discover open roles from companies hiring on SnapHire and take the next step in your career.
            </p>

            <form className="lp-search" onSubmit={handleSearch} role="search">
              <div className="lp-search-field">
                <Search size={18} aria-hidden />
                <input
                  type="text"
                  placeholder="Job title, skills or company"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  aria-label="Job title, skills or company"
                />
              </div>
              <span className="lp-search-divider" aria-hidden />
              <div className="lp-search-field">
                <MapPin size={18} aria-hidden />
                <input
                  type="text"
                  placeholder="Location"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  aria-label="Location"
                />
              </div>
              <button type="submit" className="btn btn-primary lp-search-btn">
                Search Jobs
              </button>
            </form>

            <div className="lp-popular">
              <span>Popular searches:</span>
              {POPULAR_SEARCHES.map((term) => (
                <Link
                  key={term}
                  to={`${viewAllJobsPath}?keyword=${encodeURIComponent(term)}`}
                  className="lp-chip"
                >
                  {term}
                </Link>
              ))}
            </div>
          </div>

          <div className="lp-hero-visual" aria-hidden="true">
            <div className="lp-hero-blob" />
            <div className="lp-hero-photo-wrap">
              <img
                className="lp-hero-photo"
                src="/hero_girl.png"
                alt="Woman holding laptop"
                width={420}
                height={520}
              />
            </div>

            <div className="lp-float-card lp-float-match">
              <div className="lp-float-match-header">
                <Sparkles size={14} />
                <span>Resume Match Score</span>
              </div>
              <div className="lp-float-match-score">92%</div>
              <div className="lp-float-match-label">Excellent Match</div>
              <div className="lp-float-chart" />
            </div>

            {market && market.companies.length > 0 && (
              <div className="lp-float-card lp-float-candidates">
                <div className="lp-avatar-stack">
                  {market.companies.slice(0, 3).map((company) => (
                    <span key={company}>{company.charAt(0).toUpperCase()}</span>
                  ))}
                </div>
                <div>
                  <strong>{companyCount}</strong>
                  <small>{market.companies.length === 1 && !market.partial ? 'Company hiring' : 'Companies hiring'}</small>
                </div>
              </div>
            )}

            {market && market.companies.length > 0 && (
              <div className="lp-float-card lp-float-companies">
                <small>Hiring Now</small>
                <div className="lp-company-logos">
                  {market.companies.slice(0, 4).map((company) => (
                    <span key={company} className="lp-company-logo" title={company}>
                      <CompanyLogo name={company} size={20} />
                    </span>
                  ))}
                  {(market.companies.length > 4 || market.partial) && (
                    <span className="lp-company-more">+{Math.max(market.companies.length - 4, 0)}{market.partial ? '+' : ''}</span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Floating stats */}
        <div className="container">
          <div className="lp-stats-card">
            {stats.map((stat) => (
              <div key={stat.label} className="lp-stat-item">
                <div className={`lp-stat-icon ${stat.color}`}>
                  <stat.icon size={20} />
                </div>
                <div>
                  <div className="lp-stat-value">{stat.value}</div>
                  <div className="lp-stat-label">{stat.label}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== ROLE / WORKSPACE SELECTION ===== */}
      <section className="section lp-workspace-select">
        <div className="container">
          <div className="workspace-select-header">
            <h2 className="workspace-select-title">
              What are you <span className="lp-gradient-text">looking</span> to do?
            </h2>
            <p className="workspace-select-subtitle">
              Choose your experience to get started.
            </p>
          </div>

          <div className="workspace-cards-grid">
            {/* CARD 1 — CANDIDATE */}
            <button
              type="button"
              className="workspace-card"
              onClick={() => handleSelectWorkspace('CANDIDATE')}
              aria-label="Candidate - Find opportunities that match your skills and career goals."
            >
              <div className="workspace-card-icon" aria-hidden="true">
                <User size={26} />
              </div>

              <div className="workspace-card-body-row">
                <div className="workspace-card-info">
                  <h3 className="workspace-card-title">Candidate</h3>

                  <p className="workspace-card-desc">
                    Find opportunities that match your skills and career goals.
                  </p>

                  <ul className="workspace-card-features">
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>Find Jobs</span>
                    </li>
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>Manage Resumes</span>
                    </li>
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>AI Career Assistant</span>
                    </li>
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>Track Interviews</span>
                    </li>
                  </ul>
                </div>

                <div className="workspace-card-visual" aria-hidden="true">
                  <img src="/candidate_3d.png" alt="Candidate experience illustration" />
                </div>
              </div>

              <span className="workspace-card-cta">
                Continue as Candidate
                <ArrowRight size={18} className="workspace-card-cta-arrow" aria-hidden="true" />
              </span>
            </button>

            {/* CARD 2 — RECRUITER */}
            <button
              type="button"
              className="workspace-card"
              onClick={() => handleSelectWorkspace('RECRUITER')}
              aria-label="Recruiter - Find great talent and build your next team."
            >
              <div className="workspace-card-icon" aria-hidden="true">
                <Building2 size={26} />
              </div>

              <div className="workspace-card-body-row">
                <div className="workspace-card-info">
                  <h3 className="workspace-card-title">Recruiter</h3>

                  <p className="workspace-card-desc">
                    Find great talent and build your next team.
                  </p>

                  <ul className="workspace-card-features">
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>Post Jobs</span>
                    </li>
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>Review Applicants</span>
                    </li>
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>Schedule Interviews</span>
                    </li>
                    <li className="workspace-card-feature">
                      <CheckCircle2 size={16} className="workspace-card-feature-icon" aria-hidden="true" />
                      <span>Hire Talent</span>
                    </li>
                  </ul>
                </div>

                <div className="workspace-card-visual" aria-hidden="true">
                  <img src="/recruiter_3d.png" alt="Recruiter experience illustration" />
                </div>
              </div>

              <span className="workspace-card-cta">
                Continue as Recruiter
                <ArrowRight size={18} className="workspace-card-cta-arrow" aria-hidden="true" />
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* ===== WHY ===== */}
      <section className="section lp-why">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">
              Why choose <span className="lp-gradient-text">SnapHire</span>?
            </h2>
          </div>
          <div className="lp-features-grid">
            {FEATURES.map((feature) => (
              <div key={feature.title} className="lp-feature-card">
                <div className={`lp-feature-icon tone-${feature.tone}`}>
                  <feature.icon size={22} />
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ===== EMPLOYER ===== */}
      <section className="section lp-employer-section">
        <div className="container">
          <div className="lp-employer-card">
            <div className="lp-employer-visual">
              <div className="lp-employer-blob" />
              <img
                src="/employer_man.png"
                alt="Employer"
                className="lp-employer-photo"
              />
              <div className="lp-employer-float">
                <div className="lp-employer-float-value">{market ? market.activeJobs.toLocaleString() : '—'}</div>
                <div className="lp-employer-float-label">{market?.activeJobs === 1 ? 'Job open right now' : 'Jobs open right now'}</div>
                <div className="lp-employer-mini-chart" />
              </div>
            </div>
            <div className="lp-employer-copy">
              <p className="lp-eyebrow">FOR EMPLOYERS</p>
              <h2>Hire top talent, faster</h2>
              <p>
                Post jobs, find the right candidates, and build your dream team with our powerful hiring platform.
              </p>
              <ul className="lp-check-list">
                {EMPLOYER_POINTS.map((point) => (
                  <li key={point}>
                    <CheckCircle2 size={18} />
                    {point}
                  </li>
                ))}
              </ul>
              <div className="lp-employer-actions">
                <button type="button" className="btn btn-primary btn-lg" onClick={handlePostJob}>
                  Post a Job Now
                </button>
                <Link to="/register/recruiter" className="btn btn-outline btn-lg">
                  Explore Solutions
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ===== TESTIMONIALS ===== */}
      <section className="section">
        <div className="container">
          <div className="section-header">
            <h2 className="section-title">The SnapHire experience</h2>
            <p className="section-subtitle">
              Sample feedback, shown for illustration only — not verified customer reviews.
            </p>
          </div>
          <div className="lp-testimonials">
            {TESTIMONIALS.map((item) => (
              <article key={item.name} className="lp-testimonial">
                <div className="lp-quote">“</div>
                <p>{item.text}</p>
                <div className="lp-testimonial-author">
                  <div className="avatar avatar-md">{item.initials}</div>
                  <div>
                    <div className="testimonial-name">{item.name}</div>
                    <div className="testimonial-role">{item.role}</div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ===== FINAL CTA ===== */}
      <section className="lp-final-cta">
        <div className="container lp-final-cta-inner">
          <div>
            <h2>Ready to take the next step?</h2>
            <p>Create an account in minutes and start applying or hiring today.</p>
          </div>
          <div className="lp-final-cta-actions">
            <Link to="/jobs" className="btn btn-primary btn-lg">
              Find Your Next Job
            </Link>
            <button type="button" className="btn btn-lg lp-cta-secondary" onClick={handlePostJob}>
              I&apos;m Hiring
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Home;
