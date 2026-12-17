import React from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, User, ShieldCheck, ArrowRight } from 'lucide-react';

/**
 * Landing point for /register. This page collects no data and calls no API — it only
 * routes visitors to the dedicated signup flow for their role. Actual registration logic
 * (form fields, validation, account creation) lives entirely in RegisterCandidate and
 * RegisterRecruiter; keeping it there avoids a second, divergent copy of that logic.
 */
const RegisterRoleSelect: React.FC = () => {
  return (
    <div className="role-select-page">
      <Link to="/" className="logo" style={{ marginBottom: '2.5rem' }}>
        <span className="logo-icon"><Briefcase size={20} strokeWidth={2.5} /></span>
        SnapHire
      </Link>

      <div className="card role-select-card">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-extrabold mb-2">Create your account</h1>
          <p className="text-muted">Choose how you want to use SnapHire to get started.</p>
        </div>

        <div className="role-select-grid">
          <Link to="/register/candidate" className="card card-hover role-select-option role-select-option-candidate">
            <span className="role-select-icon"><User size={24} /></span>
            <h3 className="role-select-title">I'm a Candidate</h3>
            <p className="role-select-text">Find jobs, build your profile, and connect with top companies.</p>
            <span className="role-select-cta">Continue as candidate <ArrowRight size={14} /></span>
          </Link>

          <Link to="/register/recruiter" className="card card-hover role-select-option role-select-option-recruiter">
            <span className="role-select-icon"><Briefcase size={24} /></span>
            <h3 className="role-select-title">I'm a Recruiter</h3>
            <p className="role-select-text">Post jobs, find candidates, and hire the best talent.</p>
            <span className="role-select-cta">Continue as recruiter <ArrowRight size={14} /></span>
          </Link>
        </div>

        <p className="auth-footnote" style={{ justifyContent: 'center', marginTop: '1.75rem' }}>
          <ShieldCheck size={16} />
          Your data is safe and secure with us.
        </p>
      </div>

      <p className="text-sm text-muted mt-6">
        Already have an account? <Link to="/login" className="text-link font-semibold">Log in</Link>
      </p>
    </div>
  );
};

export default RegisterRoleSelect;
