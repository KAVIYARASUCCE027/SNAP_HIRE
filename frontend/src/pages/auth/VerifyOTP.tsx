import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, ArrowRight } from 'lucide-react';
import { authService, isPasswordResetUnavailable, PASSWORD_RESET_UNAVAILABLE } from '../../api/authService';
import { getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';

const VerifyOTP: React.FC = () => {
  const [searchParams] = useSearchParams();
  const email = searchParams.get('email') || '';
  
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [timeLeft, setTimeLeft] = useState(300); // 5 minutes
  
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const navigate = useNavigate();
  const { success } = useToast();

  useEffect(() => {
    if (!email) {
      navigate('/forgot-password');
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(timer);
  }, [email, navigate]);

  const handleChange = (index: number, value: string) => {
    if (!/^[0-9]*$/.test(value)) return;

    const newOtp = [...otp];
    // Take only the last character if multiple are pasted/typed quickly
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);

    // Auto-focus next input
    if (value && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otp[index] && index > 0) {
      // Auto-focus previous input on backspace if current is empty
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    e.preventDefault();
    const pastedData = e.clipboardData.getData('text/plain').slice(0, 6).replace(/[^0-9]/g, '');
    if (pastedData) {
      const newOtp = [...otp];
      for (let i = 0; i < pastedData.length; i++) {
        if (i < 6) newOtp[i] = pastedData[i];
      }
      setOtp(newOtp);
      // Focus the next empty input or the last one
      const nextFocus = Math.min(pastedData.length, 5);
      inputRefs.current[nextFocus]?.focus();
    }
  };

  const handleResend = async () => {
    try {
      await authService.forgotPassword(email);
      success('A new code has been sent to your email.');
      setError(null);
      setTimeLeft(300);
      setOtp(['', '', '', '', '', '']);
      inputRefs.current[0]?.focus();
    } catch (err) {
      setError(isPasswordResetUnavailable(err) ? PASSWORD_RESET_UNAVAILABLE : getErrorMessage(err));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const otpValue = otp.join('');
    
    if (otpValue.length < 6) {
      setError('Please enter the complete 6-digit code.');
      return;
    }

    setError(null);
    setIsLoading(true);

    try {
      await authService.verifyOTP({ email, otp: otpValue });
      success('Code verified.');
      navigate(`/reset-password?email=${encodeURIComponent(email)}&otp=${otpValue}`);
    } catch (err) {
      setError(isPasswordResetUnavailable(err) ? PASSWORD_RESET_UNAVAILABLE : getErrorMessage(err));
    } finally {
      setIsLoading(false);
    }
  };

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="flex justify-center items-center py-12 px-4 bg-muted" style={{ minHeight: 'calc(100vh - var(--header-height))' }}>
      <div className="card w-full max-w-md p-8 text-center">
        <div className="w-16 h-16 bg-primary-50 rounded-full flex items-center justify-center mx-auto mb-6">
          <ShieldCheck size={32} className="text-primary-600" />
        </div>
        
        <h1 className="text-2xl font-bold mb-2">Check your email</h1>
        <p className="text-muted text-sm leading-relaxed mb-8">
          We've sent a 6-digit verification code to<br/>
          <span className="font-semibold text-primary">{email}</span>
        </p>

        {error && (
          <div className="alert alert-error mb-6 text-left">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-8">
          <div className="otp-group" onPaste={handlePaste}>
            {otp.map((digit, index) => (
              <input
                key={index}
                ref={(el) => { inputRefs.current[index] = el; }}
                type="text"
                inputMode="numeric"
                className={`otp-input ${error ? 'error' : ''}`}
                value={digit}
                onChange={e => handleChange(index, e.target.value)}
                onKeyDown={e => handleKeyDown(index, e)}
                maxLength={1}
                autoFocus={index === 0}
              />
            ))}
          </div>

          <button type="submit" className="btn btn-primary btn-lg w-full" disabled={isLoading || otp.join('').length < 6}>
            {isLoading ? (
              <><span className="spinner spinner-sm spinner-white" /> Verifying…</>
            ) : (
              <>Verify Code <ArrowRight size={18} /></>
            )}
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-light text-sm">
          {timeLeft > 0 ? (
            <p className="text-muted">
              Code expires in <span className="font-semibold text-primary">{formatTime(timeLeft)}</span>
            </p>
          ) : (
            <p className="text-danger-600 font-medium">Code expired</p>
          )}
          
          <p className="mt-2 text-muted">
            Didn't receive the code?{' '}
            <button 
              onClick={handleResend}
              className="font-semibold text-primary-600 hover:underline bg-transparent border-none p-0 cursor-pointer"
              style={timeLeft > 0 ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
              disabled={timeLeft > 0}
            >
              Resend code
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default VerifyOTP;
