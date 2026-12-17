import React, { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, ShieldCheck, CheckCircle2, Search, Users, User } from 'lucide-react';
import { authService } from '../../api/authService';
import useAuthStore from '../../store/authStore';
import { useToast } from '../../contexts/ToastContext';
import { getErrorMessage } from '../../api/client';
import AuthLayout from '../../layouts/AuthLayout';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';
import type { User as AccountUser } from '../../store/authStore';

const PERKS = [
  { icon: ShieldCheck, title: 'Secure & Trusted', text: 'Your data is safe with us' },
  { icon: Search, title: 'Verified Opportunities', text: 'Genuine jobs and verified companies' },
  { icon: Users, title: 'Smarter Connections', text: 'Connect with the right opportunities' },
];

const Login: React.FC = () => {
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
    const from = location.state?.from?.pathname || (user.role === 'CANDIDATE' ? '/candidate/dashboard' : '/recruiter/dashboard');
    navigate(from, { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    try {
      const data = await authService.login(formData);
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
      eyebrow="Candidate Login"
      heading="Welcome back!"
      subheading={<>Log in to your account and continue your journey as a <strong className="text-primary-600">Candidate</strong>.</>}
      illustration="/login_illustration.png"
      perks={PERKS}
      infoCard={
        <div className="auth-info-card">
          <span className="auth-info-card-check"><CheckCircle2 size={13} strokeWidth={3} /></span>
          <div className="auth-info-card-icon"><User size={26} /></div>
          <h3 className="auth-info-card-title">Candidate Portal</h3>
          <p className="auth-info-card-text">Find jobs, build your profile, and connect with top companies.</p>
        </div>
      }
      rightPanelTopLink={<>Don't have an account? <Link to="/register/candidate">Sign up</Link></>}
      formTitle="Log in to your account"
      formSubtitle="Enter your credentials to access your account"
    >
      <GoogleSignInButton role="CANDIDATE" returnTo={location.state?.from?.pathname} />

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="form-group">
          <label className="form-label" htmlFor="email">Email Address</label>
          <div className="input-group">
            <Mail size={16} className="input-icon" />
            <input
              id="email" type="email" name="email" required
              value={formData.email} onChange={handleChange}
              placeholder="Enter your email" className="form-input" autoComplete="email"
            />
          </div>
        </div>

        <div className="form-group">
          <div className="flex justify-between mb-2">
            <label className="form-label" htmlFor="password" style={{ marginBottom: 0 }}>Password</label>
            <Link to="/forgot-password" className="text-sm font-semibold text-primary-600">Forgot password?</Link>
          </div>
          <div className="input-group">
            <Lock size={16} className="input-icon" />
            <input
              id="password" type={showPassword ? 'text' : 'password'} name="password" required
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
        Hiring for your team? <Link to="/login/recruiter" className="text-link font-semibold">Log in as a recruiter</Link>
      </p>

      <p className="auth-footnote">
        <ShieldCheck size={16} />
        We use industry-standard encryption to keep your data safe and secure.
      </p>
    </AuthLayout>
  );
};

export default Login;
