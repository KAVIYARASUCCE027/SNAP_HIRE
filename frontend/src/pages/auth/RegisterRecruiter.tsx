import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Briefcase, Eye, EyeOff, ShieldCheck, Layers, BarChart3, User, Mail, Phone, Lock, Building } from 'lucide-react';
import { authService } from '../../api/authService';
import { recruiterProfileService } from '../../api/recruiterProfileService';
import useAuthStore from '../../store/authStore';
import { useToast } from '../../contexts/ToastContext';
import { getErrorMessage } from '../../api/client';
import AuthLayout from '../../layouts/AuthLayout';
import GoogleSignInButton from '../../components/auth/GoogleSignInButton';

const PERKS = [
  { icon: Briefcase, title: 'Post Unlimited Jobs', text: 'Reach the right candidates and build your dream team.' },
  { icon: Layers, title: 'Manage Applications', text: 'Track, filter, and manage all applications in one place.' },
  { icon: BarChart3, title: 'Hiring Dashboard', text: 'Track applications, shortlists, and hires at a glance.' },
];

const RegisterRecruiter: React.FC = () => {
  const [formData, setFormData] = useState({
    fullName: '', workEmail: '', companyName: '', companySize: '', phone: '', designation: '', password: '', confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const setAuth = useAuthStore((s) => s.setAuth);
  const { showRegistrationSuccess, error: showError } = useToast();

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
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
      const data = await authService.register({ email: formData.workEmail, password: formData.password, role: 'RECRUITER' });

      const nameParts = formData.fullName.trim().split(' ');
      const firstName = nameParts[0] || 'Recruiter';
      const lastName = nameParts.slice(1).join(' ') || '';

      setAuth(data.accessToken, data.refreshToken, { ...data.user, firstName, lastName, role: 'RECRUITER' });

      // Save recruiter profile to MongoDB Atlas via recruiter-service.
      await recruiterProfileService.updateMyProfile({
        firstName, lastName, email: formData.workEmail,
        companyName: formData.companyName, companySize: formData.companySize,
        phone: formData.phone, designation: formData.designation,
      });

      showRegistrationSuccess('RECRUITER', '/recruiter/dashboard');
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout
      eyebrow="Join as a recruiter 🚀"
      heading="Create your recruiter account"
      subheading="Get started in minutes and connect with top talent."
      illustration="/recruiter_illustration.png"
      perks={PERKS}
      rightPanelTopLink={<>Already have an account? <Link to="/login/recruiter">Log in</Link></>}
      formTitle="Create recruiter account"
      formSubtitle="Fill in your details to get started"
    >
      <GoogleSignInButton role="RECRUITER" mode="signup" />

      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label" htmlFor="r-fullName">Full Name</label>
            <div className="input-group">
              <User size={16} className="input-icon" />
              <input id="r-fullName" type="text" name="fullName" required value={formData.fullName} onChange={handleChange} placeholder="Enter your full name" className="form-input" autoComplete="name" />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="workEmail">Work Email</label>
            <div className="input-group">
              <Mail size={16} className="input-icon" />
              <input id="workEmail" type="email" name="workEmail" required value={formData.workEmail} onChange={handleChange} placeholder="Enter your work email" className="form-input" autoComplete="email" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label" htmlFor="companyName">Company Name</label>
            <div className="input-group">
              <Building size={16} className="input-icon" />
              <input id="companyName" type="text" name="companyName" required value={formData.companyName} onChange={handleChange} placeholder="Enter company name" className="form-input" />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="companySize">Company Size</label>
            <select id="companySize" name="companySize" value={formData.companySize} onChange={handleChange} className="form-select">
              <option value="">Select company size</option>
              <option value="1-10">1-10 employees</option>
              <option value="11-50">11-50 employees</option>
              <option value="51-200">51-200 employees</option>
              <option value="201-500">201-500 employees</option>
              <option value="500+">500+ employees</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label" htmlFor="r-phone">Phone Number</label>
            <div className="input-group">
              <Phone size={16} className="input-icon" />
              <input id="r-phone" type="tel" name="phone" value={formData.phone} onChange={handleChange} placeholder="Enter phone number" className="form-input" autoComplete="tel" />
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="designation">Designation</label>
            <div className="input-group">
              <User size={16} className="input-icon" />
              <input id="designation" type="text" name="designation" value={formData.designation} onChange={handleChange} placeholder="Your designation" className="form-input" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="form-group">
            <label className="form-label" htmlFor="r-password">Password</label>
            <div className="input-group">
              <Lock size={16} className="input-icon" />
              <input id="r-password" type={showPassword ? 'text' : 'password'} name="password" required value={formData.password} onChange={handleChange} placeholder="Create a strong password" className="form-input" autoComplete="new-password" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="input-action" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>
          <div className="form-group">
            <label className="form-label" htmlFor="r-confirmPassword">Confirm Password</label>
            <div className="input-group">
              <Lock size={16} className="input-icon" />
              <input id="r-confirmPassword" type={showPassword ? 'text' : 'password'} name="confirmPassword" required value={formData.confirmPassword} onChange={handleChange} placeholder="Confirm your password" className="form-input" autoComplete="new-password" />
            </div>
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
        We use industry-standard encryption to keep your data safe and secure.
      </p>
    </AuthLayout>
  );
};

export default RegisterRecruiter;
