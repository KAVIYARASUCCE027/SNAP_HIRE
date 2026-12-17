import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { User, Eye, EyeOff, ShieldCheck, CheckCircle2, Mail, Phone, Lock } from 'lucide-react';
import { authService } from '../../api/authService';
import { userService } from '../../api/userService';
import useAuthStore from '../../store/authStore';
import { useToast } from '../../contexts/ToastContext';
import { getErrorMessage } from '../../api/client';
import AuthLayout from '../../layouts/AuthLayout';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';

const RegisterCandidate: React.FC = () => {
  const [formData, setFormData] = useState({
    fullName: '', email: '', phone: '', password: '', confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const setAuth = useAuthStore((s) => s.setAuth);
  const { showRegistrationSuccess, error: showError } = useToast();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (formData.password !== formData.confirmPassword) {
      showError('Passwords do not match');
      return;
    }
    if (!agreeTerms) {
      showError('You must agree to the Terms of Service and Privacy Policy');
      return;
    }

    setIsLoading(true);
    try {
      const data = await authService.register({ email: formData.email, password: formData.password, role: 'CANDIDATE' });

      const nameParts = formData.fullName.trim().split(' ');
      const firstName = nameParts[0] || 'Candidate';
      const lastName = nameParts.slice(1).join(' ') || '';

      setAuth(data.accessToken, data.refreshToken, { ...data.user, firstName, lastName, role: 'CANDIDATE' });

      // Persist the details the form already collected so recruiters can see who applied.
      await userService.saveIdentityQuietly({ firstName, lastName, email: formData.email, phone: formData.phone });

      showRegistrationSuccess('CANDIDATE', '/candidate/dashboard');
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Join SnapHire"
      heading="Create your account and get started"
      subheading="Join as a candidate to find your dream job, build your resume, and connect with top companies."
      illustration="/signup_illustration.png"
      infoCard={
        <div className="auth-info-card">
          <span className="auth-info-card-check"><CheckCircle2 size={13} strokeWidth={3} /></span>
          <div className="auth-info-card-icon"><User size={26} /></div>
          <h3 className="auth-info-card-title">I'm a Candidate</h3>
          <p className="auth-info-card-text">Find jobs, build your profile, and connect with top companies.</p>
        </div>
      }
      rightPanelTopLink={<>Already have an account? <Link to="/login">Log in</Link></>}
      formTitle="Create your account"
      formSubtitle="Fill in your details to get started"
    >
      <div className="auth-role-banner">
        <span className="auth-role-banner-icon"><User size={20} /></span>
        <div>
          <span className="auth-role-banner-label">You're signing up as</span>
          <span className="auth-role-banner-value">Candidate</span>
        </div>
      </div>

      <GoogleSignInButton role="CANDIDATE" mode="signup" />

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label" htmlFor="fullName">Full Name</label>
            <div className="input-group">
              <User size={16} className="input-icon" />
              <input id="fullName" type="text" name="fullName" required value={formData.fullName} onChange={handleChange} placeholder="Enter your full name" className="form-input" autoComplete="name" />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">Email Address</label>
            <div className="input-group">
              <Mail size={16} className="input-icon" />
              <input id="reg-email" type="email" name="email" required value={formData.email} onChange={handleChange} placeholder="Enter your email" className="form-input" autoComplete="email" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label" htmlFor="phone">Phone Number</label>
            <div className="input-group">
              <Phone size={16} className="input-icon" />
              <input id="phone" type="tel" name="phone" value={formData.phone} onChange={handleChange} placeholder="Enter your phone number" className="form-input" autoComplete="tel" />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-password">Password</label>
            <div className="input-group">
              <Lock size={16} className="input-icon" />
              <input id="reg-password" type={showPassword ? 'text' : 'password'} name="password" required value={formData.password} onChange={handleChange} placeholder="Create a strong password" className="form-input" autoComplete="new-password" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="input-action" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="confirmPassword">Confirm Password</label>
          <div className="input-group">
            <Lock size={16} className="input-icon" />
            <input id="confirmPassword" type={showPassword ? 'text' : 'password'} name="confirmPassword" required value={formData.confirmPassword} onChange={handleChange} placeholder="Confirm your password" className="form-input" autoComplete="new-password" />
          </div>
        </div>

        <label className="form-checkbox-wrapper">
          <input type="checkbox" className="form-checkbox" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} />
          <span className="text-sm">I agree to the <Link to="/terms" className="text-link">Terms of Service</Link> and <Link to="/privacy" className="text-link">Privacy Policy</Link></span>
        </label>

        <button type="submit" disabled={isLoading} className="btn btn-primary btn-lg w-full">
          {isLoading ? 'Creating account…' : 'Create Account'}
        </button>
      </form>

      <p className="auth-footnote">
        <ShieldCheck size={16} />
        Your data is safe and secure with us.
      </p>
    </AuthLayout>
  );
};

export default RegisterCandidate;
