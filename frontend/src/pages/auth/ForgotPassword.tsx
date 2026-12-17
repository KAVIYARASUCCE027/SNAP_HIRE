import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Mail, ArrowRight, ArrowLeft } from 'lucide-react';
import { authService, isPasswordResetUnavailable, PASSWORD_RESET_UNAVAILABLE } from '../../api/authService';
import { getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';

const ForgotPassword: React.FC = () => {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const navigate = useNavigate();
  const { success } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);

    try {
      await authService.forgotPassword(email);
      success('We sent a verification code to your email.');
      navigate(`/verify-otp?email=${encodeURIComponent(email)}`);
    } catch (err) {
      setError(isPasswordResetUnavailable(err) ? PASSWORD_RESET_UNAVAILABLE : getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex justify-center items-center py-12 px-4 bg-muted" style={{ minHeight: 'calc(100vh - var(--header-height))' }}>
      <div className="card w-full max-w-md p-8">
        <Link to="/login" className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-primary mb-6 transition-colors">
          <ArrowLeft size={16} /> Back to login
        </Link>
        
        <div className="mb-8">
          <h1 className="text-2xl font-bold mb-2">Forgot your password?</h1>
          <p className="text-muted text-sm leading-relaxed">
            Enter the email address associated with your account and we'll send you a 6-digit code to reset your password.
          </p>
        </div>

        {error && (
          <div className="alert alert-error mb-6">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="form-group mb-0">
            <label className="form-label" htmlFor="email">Email Address</label>
            <div className="input-group">
              <span className="input-icon"><Mail size={16} /></span>
              <input
                id="email"
                type="email"
                className="form-input form-input-lg"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
                autoFocus
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={isLoading || !email}>
            {isLoading ? (
              <><span className="spinner spinner-sm spinner-white" /> Sending…</>
            ) : (
              <>Send code <ArrowRight size={18} /></>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ForgotPassword;
