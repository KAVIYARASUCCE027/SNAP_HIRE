import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Lock, Eye, EyeOff, CheckCircle } from 'lucide-react';
import { authService, isPasswordResetUnavailable, PASSWORD_RESET_UNAVAILABLE } from '../../api/authService';
import { getErrorMessage } from '../../api/client';

const ResetPassword: React.FC = () => {
  const [searchParams] = useSearchParams();
  const email = searchParams.get('email') || '';
  const otp = searchParams.get('otp') || '';
  
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const strength = (() => {
    let score = 0;
    if (password.length >= 8) score += 1;
    if (/[A-Z]/.test(password)) score += 1;
    if (/[0-9]/.test(password)) score += 1;
    if (/[^A-Za-z0-9]/.test(password)) score += 1;
    return score;
  })();
  const strengthLabel = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][strength];
  const strengthColor = ['var(--danger-500)', 'var(--warning-500)', '#eab308', 'var(--success-500)', 'var(--success-600)'][strength];

  const navigate = useNavigate();

  React.useEffect(() => {
    if (!email || !otp) {
      navigate('/forgot-password');
    }
  }, [email, otp, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsLoading(true);

    try {
      await authService.resetPassword({ email, otp, newPassword: password });
      setIsSuccess(true);
    } catch (err) {
      setError(isPasswordResetUnavailable(err) ? PASSWORD_RESET_UNAVAILABLE : getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="flex justify-center items-center py-12 px-4 bg-muted" style={{ minHeight: 'calc(100vh - var(--header-height))' }}>
        <div className="card w-full max-w-md p-8 text-center animate-fade-in">
          <div className="w-16 h-16 bg-success-50 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle size={32} className="text-success-600" />
          </div>
          <h1 className="text-2xl font-bold mb-2">Password Reset Successful</h1>
          <p className="text-muted text-sm leading-relaxed mb-8">
            Your password has been successfully reset. You can now log in with your new password.
          </p>
          <button onClick={() => navigate('/login')} className="btn btn-primary btn-lg w-full">
            Back to log in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-center items-center py-12 px-4 bg-muted" style={{ minHeight: 'calc(100vh - var(--header-height))' }}>
      <div className="card w-full max-w-md p-8">
        <div className="mb-8">
          <h1 className="text-2xl font-bold mb-2">Set new password</h1>
          <p className="text-muted text-sm leading-relaxed">
            Create a new, strong password for your account.
          </p>
        </div>

        {error && (
          <div className="alert alert-error mb-6">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="form-group mb-0">
            <label className="form-label" htmlFor="password">New Password</label>
            <div className="input-group">
              <span className="input-icon"><Lock size={16} /></span>
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className="form-input form-input-lg"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="••••••••"
                autoFocus
              />
              <button type="button" className="input-action" onClick={() => setShowPassword(!showPassword)} tabIndex={-1}>
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {password && (
              <div style={{ marginTop: '0.65rem' }}>
                <div style={{ display: 'flex', gap: '0.25rem', marginBottom: '0.35rem' }}>
                  {[0, 1, 2, 3].map((i) => (
                    <div
                      key={i}
                      style={{
                        flex: 1,
                        height: 4,
                        borderRadius: 999,
                        background: i < strength ? strengthColor : 'var(--secondary-200)',
                      }}
                    />
                  ))}
                </div>
                <p className="text-xs" style={{ color: strengthColor, margin: 0 }}>
                  Password strength: {strengthLabel}
                </p>
              </div>
            )}
            {!password && <p className="text-xs text-muted mt-1">Use 8+ characters with mixed case, numbers, and symbols</p>}
          </div>

          <div className="form-group mb-0">
            <label className="form-label" htmlFor="confirmPassword">Confirm New Password</label>
            <div className="input-group">
              <span className="input-icon"><Lock size={16} /></span>
              <input
                id="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                className="form-input form-input-lg"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder="••••••••"
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full mt-6" disabled={isLoading || !password || !confirmPassword}>
            {isLoading ? (
              <><span className="spinner spinner-sm spinner-white" /> Saving...</>
            ) : (
              'Reset Password'
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

export default ResetPassword;
