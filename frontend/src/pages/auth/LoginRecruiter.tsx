import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, ShieldCheck, Briefcase, Users } from 'lucide-react';
import { authService } from '../../api/authService';
import useAuthStore from '../../store/authStore';
import { useToast } from '../../contexts/ToastContext';
import { getErrorMessage } from '../../api/client';
import AuthLayout from '../../layouts/AuthLayout';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import type { User as AccountUser } from '../../store/authStore';

const PERKS = [
  { icon: ShieldCheck, title: 'Secure & Trusted', text: 'Industry-standard security protects your data.' },
  { icon: Briefcase, title: 'Post & Manage Jobs', text: 'Create postings and find the right candidates faster.' },
  { icon: Users, title: 'Smart Hiring', text: 'Shortlist, communicate, and hire top talent seamlessly.' },
];

const LoginRecruiter: React.FC = () => {
  const [formData, setFormData] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const setAuth = useAuthStore((s) => s.setAuth);
  const { success, error: showError } = useToast();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const goToDashboard = (user: AccountUser) => {
    const from = location.state?.from?.pathname || (user.role === 'RECRUITER' ? '/recruiter/dashboard' : '/candidate/dashboard');
    navigate(from, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const data = await authService.login(formData);
      // Trust the account's real role from the backend rather than assuming RECRUITER just
      // because this is the recruiter login form — a candidate's own credentials submitted here
      // must not get silently relabeled into a role they don't actually have.
      setAuth(data.accessToken, data.refreshToken, data.user);
      success('Welcome back! You are now logged in.');
      goToDashboard(data.user);
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Welcome back, recruiter 👋"
      heading="Log in to your recruiter account"
      subheading="Access your dashboard to post jobs, manage applications, and hire top talent."
      illustration="/recruiter_illustration.png"
      perks={PERKS}
      rightPanelTopLink={<>New to SnapHire? <Link to="/register/recruiter">Create your recruiter account</Link></>}
      formTitle="Log in as a recruiter"
      formSubtitle="Enter your credentials to access your account"
    >
      <GoogleSignInButton role="RECRUITER" returnTo={location.state?.from?.pathname} />

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="form-group">
          <label className="form-label" htmlFor="work-email">Work Email</label>
          <div className="input-group">
            <Mail size={16} className="input-icon" />
            <input
              id="work-email" type="email" name="email" required
              value={formData.email} onChange={handleChange}
              placeholder="Enter your work email" className="form-input" autoComplete="email"
            />
          </div>
        </div>

        <div className="form-group">
          <div className="flex justify-between mb-2">
            <label className="form-label" htmlFor="recruiter-password" style={{ marginBottom: 0 }}>Password</label>
            <Link to="/forgot-password" className="text-sm font-semibold text-primary-600">Forgot password?</Link>
          </div>
          <div className="input-group">
            <Lock size={16} className="input-icon" />
            <input
              id="recruiter-password" type={showPassword ? 'text' : 'password'} name="password" required
              value={formData.password} onChange={handleChange}
              placeholder="Enter your password" className="form-input" autoComplete="current-password"
            />
            <button type="button" onClick={() => setShowPassword(!showPassword)} className="input-action" aria-label={showPassword ? 'Hide password' : 'Show password'}>
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <label className="form-checkbox-wrapper">
          <input type="checkbox" className="form-checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
          <span className="text-sm font-medium">Remember me</span>
        </label>

        <button type="submit" disabled={isLoading} className="btn btn-primary btn-lg w-full">
          {isLoading ? 'Logging in…' : 'Log in'}
        </button>
      </form>

      <p className="text-sm text-muted text-center mt-6">
        Looking for a job? <Link to="/login" className="text-link font-semibold">Log in as a candidate</Link>
      </p>

      <p className="auth-footnote">
        <ShieldCheck size={16} />
        We use industry-standard encryption to keep your data safe and secure.
      </p>
    </AuthLayout>
  );
};

export default LoginRecruiter;
