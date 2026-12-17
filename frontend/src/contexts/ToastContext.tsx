import React, { createContext, useContext, useState, useCallback, useRef } from 'react';
import { X, CheckCircle, AlertCircle, AlertTriangle, Info, ShieldAlert, ShieldCheck, Mail, ArrowRight } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

interface Toast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title?: string;
  message: string;
  duration?: number;
}

interface PopupAlert {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  title?: string;
  message: string;
}

interface RegistrationSuccess {
  id: string;
  role: 'CANDIDATE' | 'RECRUITER';
  dashboardPath: string;
  /** Signed up with Google: Google has already verified the email address. */
  viaGoogle?: boolean;
}

interface ToastContextType {
  toasts: Toast[];
  addToast: (toast: Omit<Toast, 'id'>) => void;
  removeToast: (id: string) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
  showPopup: (type: PopupAlert['type'], message: string, title?: string) => void;
  showRegistrationSuccess: (role: 'CANDIDATE' | 'RECRUITER', dashboardPath: string, options?: { viaGoogle?: boolean }) => void;
}

const ToastContext = createContext<ToastContextType | null>(null);

export function useToast(): ToastContextType {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

/* ── Corner toast helpers ── */
const toastIcons = {
  success: CheckCircle,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};
const toastIconColors = {
  success: 'var(--success-600)',
  error: 'var(--danger-600)',
  warning: 'var(--warning-600)',
  info: 'var(--info-600)',
};

/* ── Error / warning popup config ── */
const popupConfig = {
  error: {
    Icon: ShieldAlert,
    iconCircleBg: '#ede9fe',
    iconColor: '#4f46e5',
    badgeBg: '#ede9fe',
    badgeColor: '#5b21b6',
    badgeText: 'ERROR',
    titleColor: '#0f172a',
    btnBg: '#5b21b6',
    defaultTitle: 'Action Required',
  },
  warning: {
    Icon: AlertTriangle,
    iconCircleBg: '#fef9c3',
    iconColor: '#b45309',
    badgeBg: '#fef9c3',
    badgeColor: '#78350f',
    badgeText: 'WARNING',
    titleColor: '#0f172a',
    btnBg: '#d97706',
    defaultTitle: 'Warning',
  },
  success: {
    Icon: CheckCircle,
    iconCircleBg: '#dcfce7',
    iconColor: '#16a34a',
    badgeBg: '#dcfce7',
    badgeColor: '#14532d',
    badgeText: 'SUCCESS',
    titleColor: '#0f172a',
    btnBg: '#16a34a',
    defaultTitle: 'Success',
  },
  info: {
    Icon: Info,
    iconCircleBg: '#dbeafe',
    iconColor: '#2563eb',
    badgeBg: '#dbeafe',
    badgeColor: '#1e3a8a',
    badgeText: 'INFO',
    titleColor: '#0f172a',
    btnBg: '#2563eb',
    defaultTitle: 'Information',
  },
};

/* ──────────────────────────────────────────
   Error / Warning Popup Card
────────────────────────────────────────── */
const PopupAlertCard: React.FC<{ popup: PopupAlert; onClose: () => void }> = ({ popup, onClose }) => {
  const cfg = popupConfig[popup.type];
  const { Icon } = cfg;
  const title = popup.title ?? cfg.defaultTitle;
  const isTermsError =
    popup.type === 'error' && popup.message.toLowerCase().includes('terms of service');

  return (
    <div
      className="popup-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="popup-card">
        <button className="popup-close-btn" onClick={onClose} aria-label="Close">
          <X size={18} strokeWidth={2.5} />
        </button>

        <div className="popup-icon-circle" style={{ background: cfg.iconCircleBg }}>
          <Icon size={36} color={cfg.iconColor} strokeWidth={1.75} />
        </div>

        <span className="popup-badge-pill" style={{ background: cfg.badgeBg, color: cfg.badgeColor }}>
          {cfg.badgeText}
        </span>

        <h2 className="popup-heading" style={{ color: cfg.titleColor }}>{title}</h2>

        <p className="popup-subtitle">
          {isTermsError
            ? 'You must agree to the Terms of Service and Privacy Policy to continue.'
            : popup.message}
        </p>

        {isTermsError && (
          <div className="popup-info-box">
            <Info size={18} color="#5b21b6" strokeWidth={2} style={{ flexShrink: 0, marginTop: 1 }} />
            <p className="popup-info-text">
              Please review and accept our updated{' '}
              <Link to="/terms" className="popup-info-link" onClick={onClose}>Terms of Service</Link>{' '}
              and{' '}
              <Link to="/privacy" className="popup-info-link" onClick={onClose}>Privacy Policy</Link>{' '}
              to use all features of SnapHire.
            </p>
          </div>
        )}

        <div className="popup-divider" />

        <button
          className="popup-got-it-btn"
          style={{ background: cfg.btnBg }}
          onClick={onClose}
          autoFocus
        >
          Got it
        </button>
      </div>
    </div>
  );
};

/* ──────────────────────────────────────────
   Registration Success Popup Card
────────────────────────────────────────── */
const RegistrationSuccessCard: React.FC<{
  data: RegistrationSuccess;
  onClose: () => void;
}> = ({ data, onClose }) => {
  const navigate = useNavigate();

  const isRecruiter = data.role === 'RECRUITER';
  const subtitle = isRecruiter
    ? "Your recruiter account has been created and you're all set to start hiring top talent."
    : "Your candidate account has been created and you're all set to find your dream job.";

  const handleGoDashboard = () => {
    onClose();
    navigate(data.dashboardPath);
  };

  return (
    <div
      className="popup-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Account Created Successfully"
    >
      <div className="popup-card reg-success-card">

        {/* Close button */}
        <button className="popup-close-btn" onClick={onClose} aria-label="Close">
          <X size={18} strokeWidth={2.5} />
        </button>

        {/* ── Checkmark icon with sparkle decorations ── */}
        <div className="reg-success-icon-area">
          {/* Sparkle dots */}
          <span className="sparkle sparkle-green-dot-1" />
          <span className="sparkle sparkle-green-dot-2" />
          <span className="sparkle sparkle-purple-dot-1" />
          <span className="sparkle sparkle-star-green-1">✦</span>
          <span className="sparkle sparkle-star-green-2">✦</span>
          <span className="sparkle sparkle-star-purple">✦</span>

          {/* Main circle */}
          <div className="reg-success-icon-circle">
            <CheckCircle size={44} color="#16a34a" strokeWidth={2} />
          </div>
        </div>

        {/* Title */}
        <h2 className="reg-success-title">Account Created Successfully!</h2>

        {/* Subtitle */}
        <p className="reg-success-subtitle">{subtitle}</p>

        {/* Verification email note box */}
        <div className="reg-success-info-box">
          <div className="reg-success-mail-icon">
            {data.viaGoogle
              ? <ShieldCheck size={20} color="#16a34a" strokeWidth={1.75} />
              : <Mail size={20} color="#16a34a" strokeWidth={1.75} />}
          </div>
          {data.viaGoogle ? (
            <div>
              <p className="reg-success-info-title">Signed up with Google</p>
              <p className="reg-success-info-text">
                Google has already verified your email address, so your account is ready to use.
              </p>
            </div>
          ) : (
            <div>
              <p className="reg-success-info-title">Verification email sent!</p>
              <p className="reg-success-info-text">
                We've sent a verification link to your email address. Please verify to activate your account.
              </p>
            </div>
          )}
        </div>

        {/* Go to Dashboard button */}
        <button className="reg-success-btn" onClick={handleGoDashboard} autoFocus>
          Go to Dashboard
          <ArrowRight size={18} strokeWidth={2.5} />
        </button>

      </div>
    </div>
  );
};

/* ──────────────────────────────────────────
   Provider
────────────────────────────────────────── */
export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [popup, setPopup] = useState<PopupAlert | null>(null);
  const [regSuccess, setRegSuccess] = useState<RegistrationSuccess | null>(null);
  const counterRef = useRef(0);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const removePopup = useCallback(() => setPopup(null), []);
  const removeRegSuccess = useCallback(() => setRegSuccess(null), []);

  const addToast = useCallback(
    (toast: Omit<Toast, 'id'>) => {
      const id = `toast-${++counterRef.current}`;
      setToasts((prev) => [...prev, { ...toast, id }]);
      const dur = toast.duration ?? 4000;
      if (dur > 0) setTimeout(() => removeToast(id), dur);
    },
    [removeToast]
  );

  const showPopup = useCallback(
    (type: PopupAlert['type'], message: string, title?: string) => {
      setPopup({ id: `popup-${++counterRef.current}`, type, message, title });
    },
    []
  );

  const showRegistrationSuccess = useCallback(
    (role: 'CANDIDATE' | 'RECRUITER', dashboardPath: string, options?: { viaGoogle?: boolean }) => {
      setRegSuccess({ id: `reg-${++counterRef.current}`, role, dashboardPath, viaGoogle: options?.viaGoogle });
    },
    []
  );

  /* error → centered popup */
  const error = useCallback(
    (message: string, title?: string) => showPopup('error', message, title),
    [showPopup]
  );
  const success = useCallback(
    (message: string, title?: string) => addToast({ type: 'success', message, title }),
    [addToast]
  );
  const warning = useCallback(
    (message: string, title?: string) => addToast({ type: 'warning', message, title }),
    [addToast]
  );
  const info = useCallback(
    (message: string, title?: string) => addToast({ type: 'info', message, title }),
    [addToast]
  );

  return (
    <ToastContext.Provider value={{
      toasts, addToast, removeToast, success, error, warning, info,
      showPopup, showRegistrationSuccess,
    }}>
      {children}

      {/* Corner toasts */}
      <div className="toast-container">
        {toasts.map((toast) => {
          const ToastIcon = toastIcons[toast.type];
          return (
            <div key={toast.id} className={`toast toast-${toast.type}`}>
              <ToastIcon size={18} style={{ color: toastIconColors[toast.type], flexShrink: 0, marginTop: 1 }} />
              <div className="toast-message">
                {toast.title && <div className="toast-title">{toast.title}</div>}
                <div className="toast-text">{toast.message}</div>
              </div>
              <button className="toast-close" onClick={() => removeToast(toast.id)} aria-label="Close">
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {/* Error / warning popup */}
      {popup && <PopupAlertCard popup={popup} onClose={removePopup} />}

      {/* Registration success popup */}
      {regSuccess && <RegistrationSuccessCard data={regSuccess} onClose={removeRegSuccess} />}
    </ToastContext.Provider>
  );
};
