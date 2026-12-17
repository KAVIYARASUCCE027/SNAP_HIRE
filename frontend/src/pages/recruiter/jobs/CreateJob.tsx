import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  ArrowLeft, Check, Plus, X, Briefcase, DollarSign,
  FileText, List, CheckSquare, Star, Gift, Calendar, Globe,
  Info, Zap, Send, Save,
} from 'lucide-react';
import { jobService, type Job } from '../../../api/jobService';
import { useToast } from '../../../contexts/ToastContext';

/* ── Reusable tag-input helper ── */
interface TagInputProps {
  items: string[];
  onAdd: (v: string) => void;
  onRemove: (v: string) => void;
  placeholder: string;
  color?: 'primary' | 'green' | 'purple';
}
const TagInput: React.FC<TagInputProps> = ({ items, onAdd, onRemove, placeholder, color = 'primary' }) => {
  const [val, setVal] = useState('');
  const add = () => {
    const trimmed = val.trim();
    if (trimmed && !items.includes(trimmed)) { onAdd(trimmed); setVal(''); }
  };
  return (
    <div>
      <div className="job-form-inline-add">
        <input
          type="text"
          className="form-input flex-1"
          placeholder={placeholder}
          value={val}
          onChange={e => setVal(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        />
        <button type="button" onClick={add} className="btn btn-secondary flex-shrink-0">
          <Plus size={15} /> Add
        </button>
      </div>
      {items.length > 0 && (
        <div className="job-form-chip-box">
          {items.map(item => (
            <span key={item} className={`job-form-chip job-form-chip-${color}`}>
              {item}
              <button type="button" onClick={() => onRemove(item)} aria-label={`Remove ${item}`}>
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/* ── Bullet-list input helper ── */
interface BulletListInputProps {
  items: string[];
  onAdd: (v: string) => void;
  onRemove: (i: number) => void;
  placeholder: string;
}
const BulletListInput: React.FC<BulletListInputProps> = ({ items, onAdd, onRemove, placeholder }) => {
  const [val, setVal] = useState('');
  const add = () => {
    const trimmed = val.trim();
    if (trimmed) { onAdd(trimmed); setVal(''); }
  };
  return (
    <div>
      <div className="job-form-inline-add">
        <input
          type="text"
          className="form-input flex-1"
          placeholder={placeholder}
          value={val}
          onChange={e => setVal(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        />
        <button type="button" onClick={add} className="btn btn-secondary flex-shrink-0">
          <Plus size={15} /> Add
        </button>
      </div>
      {items.length > 0 && (
        <ul className="job-form-bullet-list">
          {items.map((item, i) => (
            <li key={i}>
              <span>{item}</span>
              <button type="button" onClick={() => onRemove(i)} aria-label="Remove item">
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/* ── Section card wrapper ── */
const Section: React.FC<{
  id: string;
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}> = ({ id, icon, title, subtitle, children }) => (
  <div id={id} className="job-form-section">
    <div className="job-form-section-header">
      <div className="job-form-section-icon">{icon}</div>
      <div>
        <h3 className="job-form-section-title">{title}</h3>
        {subtitle && <p className="job-form-section-subtitle">{subtitle}</p>}
      </div>
    </div>
    <div className="job-form-section-body">{children}</div>
  </div>
);

/* ── Field wrapper ── */
const Field: React.FC<{ label: string; hint?: string; required?: boolean; className?: string; children: React.ReactNode }> = ({
  label, hint, required, className, children,
}) => (
  <div className={`form-group ${className || ''}`} style={{ marginBottom: 0 }}>
    <label className="form-label">
      {label}
      {required && <span className="text-danger-600"> *</span>}
    </label>
    {children}
    {hint && <span className="form-hint">{hint}</span>}
  </div>
);

/* ── PREDEFINED BENEFITS ── */
const BENEFIT_OPTIONS = [
  'Health Insurance', 'Dental & Vision', 'Life Insurance',
  'Flexible Working Hours', 'Remote Work Options', 'Work From Home',
  'Learning & Development', 'Training Allowance', 'Conference Budget',
  'Stock Options / ESOP', 'Performance Bonus', 'Annual Bonus',
  'Paid Time Off (PTO)', 'Maternity / Paternity Leave', 'Sabbatical Leave',
  'Gym / Wellness Benefits', 'Meal Allowance', 'Transportation Allowance',
  'Great Work Culture', 'Team Retreats', 'Employee Referral Program',
];

/* ── Progress sections, in true document order (drives the scroll-spy pills) ── */
const FORM_SECTIONS = [
  { id: 'basic-info', label: 'Basic Info' },
  { id: 'job-description', label: 'Job Description' },
  { id: 'skills', label: 'Skills' },
  { id: 'responsibilities', label: 'Responsibilities' },
  { id: 'requirements', label: 'Requirements' },
  { id: 'compensation', label: 'Compensation' },
  { id: 'benefits', label: 'Benefits' },
  { id: 'deadline', label: 'Deadline' },
  { id: 'company-info', label: 'Company Info' },
];

/* ═══════════════════════════════════════════════════════
   Main Component
═══════════════════════════════════════════════════════ */
const CreateJob: React.FC = () => {
  const navigate = useNavigate();
  const { success, error } = useToast();
  const [loading, setLoading] = useState(false);
  const [activeSection, setActiveSection] = useState(FORM_SECTIONS[0].id);
  const formRef = useRef<HTMLFormElement>(null);

  /* ── Form state ── */
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    location: '',
    workMode: 'HYBRID',
    employmentType: 'FULL_TIME',
    experienceLevel: 'MID_LEVEL',
    minSalary: '',
    maxSalary: '',
    currency: 'INR',
    salaryPeriod: 'PA',
    applicationDeadline: '',
    companyName: '',
    companyWebsite: '',
    companyDescription: '',
    companyIndustry: '',
    companySize: '',
    companyHeadquarters: '',
  });

  /* ── Tag/list states ── */
  const [requiredSkills, setRequiredSkills] = useState<string[]>([]);
  const [preferredSkills, setPreferredSkills] = useState<string[]>([]);
  const [responsibilities, setResponsibilities] = useState<string[]>([]);
  const [qualifications, setQualifications] = useState<string[]>([]);
  const [selectedBenefits, setSelectedBenefits] = useState<string[]>([]);
  const [customBenefit, setCustomBenefit] = useState('');

  /* ── Scroll-spy: highlight whichever section sits in the "activation band" near the top ── */
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter(e => e.isIntersecting);
        if (visible.length === 0) return;
        const topmost = visible.reduce((a, b) => (a.boundingClientRect.top < b.boundingClientRect.top ? a : b));
        setActiveSection(topmost.target.id);
      },
      { rootMargin: '-15% 0px -70% 0px', threshold: 0 }
    );
    FORM_SECTIONS.forEach(s => {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, []);

  const scrollToSection = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const toggleBenefit = (b: string) => {
    setSelectedBenefits(prev => prev.includes(b) ? prev.filter(x => x !== b) : [...prev, b]);
  };

  const addCustomBenefit = () => {
    const t = customBenefit.trim();
    if (t && !selectedBenefits.includes(t)) {
      setSelectedBenefits(prev => [...prev, t]);
      setCustomBenefit('');
    }
  };

  /* ── Submit: create + optionally publish immediately ── */
  const handleSubmit = async (e: React.FormEvent, publishNow: boolean) => {
    e.preventDefault();
    if (requiredSkills.length === 0) { error('Please add at least one required skill.'); return; }
    if (responsibilities.length === 0) { error('Please add at least one responsibility.'); return; }
    if (qualifications.length === 0) { error('Please add at least one requirement / qualification.'); return; }
    if (Number(formData.minSalary) > Number(formData.maxSalary)) { error('Min salary cannot exceed max salary.'); return; }
    if (publishNow && !formData.applicationDeadline) {
      error('An application deadline is required to publish immediately.');
      return;
    }

    setLoading(true);
    try {
      let minExp = 0, maxExp = 0;
      switch (formData.experienceLevel) {
        case 'ENTRY_LEVEL':  minExp = 0;  maxExp = 1;  break;
        case 'JUNIOR':       minExp = 1;  maxExp = 3;  break;
        case 'MID_LEVEL':    minExp = 3;  maxExp = 5;  break;
        case 'SENIOR':       minExp = 5;  maxExp = 8;  break;
        case 'LEAD':         minExp = 8;  maxExp = 12; break;
        case 'EXECUTIVE':    minExp = 12; maxExp = 20; break;
      }

      const payload: Partial<Job> = {
        title: formData.title,
        description: formData.description,
        location: formData.location,
        workMode: formData.workMode as any,
        employmentType: formData.employmentType as any,
        minExperienceYears: minExp,
        maxExperienceYears: maxExp,
        minSalary: Number(formData.minSalary),
        maxSalary: Number(formData.maxSalary),
        currency: formData.currency,
        skills: requiredSkills,
        preferredSkills,
        responsibilities,
        qualifications,
        applicationDeadline: formData.applicationDeadline ? new Date(formData.applicationDeadline).toISOString() : undefined,
        companyName: formData.companyName || undefined,
      } as any;

      const created = await jobService.create(payload);

      if (publishNow) {
        // Immediately publish → triggers JobEventPublisher → RabbitMQ → Socket.IO broadcast
        await jobService.publish(created.id || created.jobId!);
        success('🚀 Job published! It is now live for all candidates in real-time.');
      } else {
        success('Job saved as draft. Publish it from Job Postings when ready.');
      }

      navigate('/recruiter/jobs');
    } catch (err: any) {
      console.error(err);
      const msg = err?.response?.data?.message || err?.message || 'Failed to post job. Please check all fields.';
      error(msg);
    } finally {
      setLoading(false);
    }
  };

  const submitIfValid = (publishNow: boolean) => {
    const form = formRef.current;
    if (form && !form.checkValidity()) { form.reportValidity(); return; }
    handleSubmit(new Event('submit') as any, publishNow);
  };

  return (
    <div className="job-form-page">

      {/* ── Header ── */}
      <Link to="/recruiter/jobs" className="job-form-back-link">
        <ArrowLeft size={15} /> Back to Jobs
      </Link>

      <h1 className="job-form-title">Post a New Job</h1>
      <p className="job-form-subtitle">
        Fill in all sections below — the more details you provide, the better candidates can evaluate fit.
      </p>

      {/* ── Progress pills (real scroll-spy: click to jump, auto-highlights on scroll) ── */}
      <div className="job-form-progress">
        {FORM_SECTIONS.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => scrollToSection(s.id)}
            className={`job-form-progress-pill ${activeSection === s.id ? 'active' : ''}`}
          >
            {i + 1}. {s.label}
          </button>
        ))}
      </div>

      <form ref={formRef} onSubmit={(e) => handleSubmit(e, false)} className="job-form">

        {/* 1. BASIC INFORMATION */}
        <Section id="basic-info" icon={<Briefcase size={18} className="text-primary-600" />} title="Basic Information" subtitle="Core job identification and type">
          <div className="job-form-grid-2">
            <Field label="Job Title" required className="job-form-col-span-2">
              <input name="title" type="text" className="form-input" value={formData.title} onChange={handleChange} required placeholder="e.g. Senior Data Analyst" />
            </Field>

            <Field label="Employment Type" required>
              <select name="employmentType" className="form-select" value={formData.employmentType} onChange={handleChange}>
                <option value="FULL_TIME">Full Time</option>
                <option value="PART_TIME">Part Time</option>
                <option value="CONTRACT">Contract</option>
                <option value="FREELANCE">Freelance</option>
                <option value="INTERNSHIP">Internship</option>
              </select>
            </Field>

            <Field label="Work Mode" required>
              <select name="workMode" className="form-select" value={formData.workMode} onChange={handleChange}>
                <option value="ONSITE">On-site</option>
                <option value="HYBRID">Hybrid</option>
                <option value="REMOTE">Remote</option>
              </select>
            </Field>

            <Field label="Experience Level" required>
              <select name="experienceLevel" className="form-select" value={formData.experienceLevel} onChange={handleChange}>
                <option value="ENTRY_LEVEL">Entry Level (0–1 yr)</option>
                <option value="JUNIOR">Junior (1–3 yrs)</option>
                <option value="MID_LEVEL">Mid Level (3–5 yrs)</option>
                <option value="SENIOR">Senior (5–8 yrs)</option>
                <option value="LEAD">Lead / Principal (8–12 yrs)</option>
                <option value="EXECUTIVE">Executive (12+ yrs)</option>
              </select>
            </Field>

            <Field label="Location" required>
              <input name="location" type="text" className="form-input" value={formData.location} onChange={handleChange} required placeholder="e.g. Bangalore, India" />
            </Field>
          </div>
        </Section>

        {/* 2. JOB DETAILS (Description) */}
        <Section id="job-description" icon={<FileText size={18} className="text-info-600" />} title="Job Description" subtitle="Overview of the role for candidates">
          <Field label="Job Description" required hint="Describe the role, the team, and what makes this position exciting.">
            <textarea name="description" className="form-textarea" style={{ minHeight: '8.125rem' }} value={formData.description} onChange={handleChange} required placeholder="e.g. We are hiring a Data Analyst to translate complex business metrics into actionable visual insights and executive dashboards..." />
          </Field>
        </Section>

        {/* 3. SKILLS */}
        <Section id="skills" icon={<Star size={18} className="text-warning-600" />} title="Skills" subtitle="Required and preferred technical skills">
          <Field label="Required Skills" required hint="Press Enter or click Add. These appear as chips on the job card.">
            <TagInput
              items={requiredSkills}
              onAdd={v => setRequiredSkills(p => [...p, v.toUpperCase()])}
              onRemove={v => setRequiredSkills(p => p.filter(x => x !== v))}
              placeholder="e.g. Python, SQL, Tableau"
              color="primary"
            />
          </Field>

          <div className="job-form-divider">
            <Field label="Preferred / Nice-to-Have Skills" hint="Bonus skills that strengthen a candidate's profile.">
              <TagInput
                items={preferredSkills}
                onAdd={v => setPreferredSkills(p => [...p, v])}
                onRemove={v => setPreferredSkills(p => p.filter(x => x !== v))}
                placeholder="e.g. Docker, Kubernetes, Google Cloud"
                color="purple"
              />
            </Field>
          </div>
        </Section>

        {/* 4. KEY RESPONSIBILITIES */}
        <Section id="responsibilities" icon={<List size={18} className="text-success-600" />} title="Key Responsibilities" subtitle="What the candidate will do day-to-day">
          <Field label="Responsibilities" required hint="Add each responsibility as a separate item. Press Enter or click Add.">
            <BulletListInput
              items={responsibilities}
              onAdd={v => setResponsibilities(p => [...p, v])}
              onRemove={i => setResponsibilities(p => p.filter((_, idx) => idx !== i))}
              placeholder="e.g. Analyze large datasets to identify patterns and trends"
            />
          </Field>
        </Section>

        {/* 5. REQUIREMENTS / QUALIFICATIONS */}
        <Section id="requirements" icon={<CheckSquare size={18} className="text-primary-600" />} title="Requirements & Qualifications" subtitle="Education, experience, and must-haves">
          <Field label="Requirements" required hint="Add each requirement as a separate bullet point.">
            <BulletListInput
              items={qualifications}
              onAdd={v => setQualifications(p => [...p, v])}
              onRemove={i => setQualifications(p => p.filter((_, idx) => idx !== i))}
              placeholder="e.g. Bachelor's degree in Statistics, Mathematics, CS, or Analytics"
            />
          </Field>
        </Section>

        {/* 6. COMPENSATION */}
        <Section id="compensation" icon={<DollarSign size={18} className="text-success-600" />} title="Compensation" subtitle="Salary range shown to candidates">
          <div className="job-form-grid-3">
            <Field label="Currency" required>
              <select name="currency" className="form-select" value={formData.currency} onChange={handleChange}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="AED">AED</option>
                <option value="SGD">SGD</option>
              </select>
            </Field>
            <Field label="Minimum Salary" required hint="Annual unless noted">
              <input name="minSalary" type="number" className="form-input" value={formData.minSalary} onChange={handleChange} required min="0" step="10000" placeholder="e.g. 700000" />
            </Field>
            <Field label="Maximum Salary" required hint="Annual unless noted">
              <input name="maxSalary" type="number" className="form-input" value={formData.maxSalary} onChange={handleChange} required min="0" step="10000" placeholder="e.g. 1100000" />
            </Field>
          </div>
          {formData.minSalary && formData.maxSalary && (
            <div className="job-form-salary-preview">
              <Info size={14} className="text-success-600" />
              <span className="job-form-salary-preview-text">
                Preview: {formData.currency === 'INR' ? '₹' : formData.currency}{(Number(formData.minSalary) / 100000).toFixed(1)}L – {formData.currency === 'INR' ? '₹' : formData.currency}{(Number(formData.maxSalary) / 100000).toFixed(1)}L PA
              </span>
            </div>
          )}
        </Section>

        {/* 7. BENEFITS */}
        <Section id="benefits" icon={<Gift size={18} className="text-danger-500" />} title="Benefits & Perks" subtitle="Select all benefits you offer">
          <div>
            <div className="job-form-benefit-grid">
              {BENEFIT_OPTIONS.map(b => {
                const selected = selectedBenefits.includes(b);
                return (
                  <button
                    key={b}
                    type="button"
                    onClick={() => toggleBenefit(b)}
                    className={`job-form-benefit-btn ${selected ? 'selected' : ''}`}
                  >
                    <span className="job-form-benefit-check">
                      {selected && <Check size={11} color="#fff" strokeWidth={3} />}
                    </span>
                    {b}
                  </button>
                );
              })}
            </div>

            <div className="job-form-divider">
              <Field label="Add Custom Benefit">
                <div className="job-form-inline-add" style={{ marginBottom: 0 }}>
                  <input type="text" className="form-input flex-1" value={customBenefit} onChange={e => setCustomBenefit(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustomBenefit(); } }} placeholder="e.g. Pet-friendly office" />
                  <button type="button" onClick={addCustomBenefit} className="btn btn-secondary flex-shrink-0">
                    <Plus size={15} /> Add
                  </button>
                </div>
              </Field>
            </div>

            {selectedBenefits.length > 0 && (
              <div className="job-form-selected-benefits">
                <p className="job-form-selected-benefits-label">Selected Benefits ({selectedBenefits.length})</p>
                <div className="flex flex-wrap gap-2">
                  {selectedBenefits.map(b => (
                    <span key={b} className="job-form-chip job-form-chip-purple">
                      {b}
                      <button type="button" onClick={() => toggleBenefit(b)} aria-label={`Remove ${b}`}>
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Section>

        {/* 8. APPLICATION DEADLINE */}
        <Section id="deadline" icon={<Calendar size={18} className="text-info-600" />} title="Application Deadline" subtitle="Last date for candidates to apply">
          <Field label="Deadline Date" hint="Leave blank if the position is open until filled.">
            <input name="applicationDeadline" type="date" className="form-input" style={{ maxWidth: '16.25rem' }} value={formData.applicationDeadline} onChange={handleChange} min={new Date().toISOString().split('T')[0]} />
          </Field>
        </Section>

        {/* 9. ABOUT THE COMPANY */}
        <Section id="company-info" icon={<Globe size={18} className="text-warning-600" />} title="About the Company" subtitle="Company info shown in candidate job view">
          <div className="job-form-grid-2">
            <Field label="Company Name" hint="Auto-filled from profile if set.">
              <input name="companyName" type="text" className="form-input" value={formData.companyName} onChange={handleChange} placeholder="e.g. Deloitte India" />
            </Field>
            <Field label="Company Website">
              <input name="companyWebsite" type="url" className="form-input" value={formData.companyWebsite} onChange={handleChange} placeholder="https://www.company.com" />
            </Field>
            <Field label="Industry">
              <select name="companyIndustry" className="form-select" value={formData.companyIndustry} onChange={handleChange}>
                <option value="">Select industry</option>
                <option value="Technology">Technology</option>
                <option value="Finance & Banking">Finance & Banking</option>
                <option value="Healthcare">Healthcare</option>
                <option value="E-Commerce">E-Commerce</option>
                <option value="Manufacturing">Manufacturing</option>
                <option value="Consulting">Consulting</option>
                <option value="Education">Education</option>
                <option value="Media & Entertainment">Media & Entertainment</option>
                <option value="Government">Government</option>
                <option value="Other">Other</option>
              </select>
            </Field>
            <Field label="Company Size">
              <select name="companySize" className="form-select" value={formData.companySize} onChange={handleChange}>
                <option value="">Select size</option>
                <option value="1-10">1–10 employees</option>
                <option value="11-50">11–50 employees</option>
                <option value="51-200">51–200 employees</option>
                <option value="201-500">201–500 employees</option>
                <option value="501-1000">501–1,000 employees</option>
                <option value="1001-5000">1,001–5,000 employees</option>
                <option value="5000+">5,000+ employees</option>
              </select>
            </Field>
            <Field label="Headquarters" hint="City, Country">
              <input name="companyHeadquarters" type="text" className="form-input" value={formData.companyHeadquarters} onChange={handleChange} placeholder="e.g. Mumbai, India" />
            </Field>
            <Field label="Company Description" hint="Shown in 'About Company' section on job card." className="job-form-col-span-2">
              <textarea name="companyDescription" className="form-textarea" style={{ minHeight: '6.25rem' }} value={formData.companyDescription} onChange={handleChange} placeholder="Brief company overview visible to candidates..." />
            </Field>
          </div>
        </Section>

        {/* ACTION BUTTONS */}

        {/* Real-time broadcast info banner */}
        <div className="job-form-broadcast-banner">
          <div className="job-form-broadcast-icon">
            <Zap size={18} className="text-primary-600" />
          </div>
          <div>
            <p className="job-form-broadcast-title">Real-time broadcast via WebSocket</p>
            <p className="job-form-broadcast-text">
              When you click <strong>Publish Now</strong>, the job is broadcast instantly over Socket.IO to every candidate
              currently browsing the job portal — no page refresh needed. A live notification banner appears at the top of their screen.
            </p>
          </div>
        </div>

        <div className="job-form-actions">
          <button type="button" onClick={() => navigate('/recruiter/jobs')} className="btn btn-ghost">
            Cancel
          </button>

          <button type="button" disabled={loading} onClick={() => submitIfValid(false)} className="btn btn-outline">
            <Save size={16} /> Save as Draft
          </button>

          <button type="button" disabled={loading} onClick={() => submitIfValid(true)} className="btn btn-primary btn-lg">
            {loading ? (
              <><span className="spinner spinner-sm spinner-white" /> Broadcasting…</>
            ) : (
              <><Send size={16} strokeWidth={2.5} /> Publish Now — Go Live ⚡</>
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

export default CreateJob;
