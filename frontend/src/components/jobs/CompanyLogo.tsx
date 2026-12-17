import React from 'react';

interface CompanyLogoProps {
  name?: string;
  /** Size of the mark in px. Every mark below is drawn relative to this, so one logo can sit in a
   *  3.25rem job-card box, a 2rem dashboard row, or a small hero chip without looking out of place. */
  size?: number;
}

/* Brand marks are drawn inline rather than hot-linked from third-party sites, so they never break
   when those sites block hotlinking or the visitor is offline, and they stay crisp at any size. */
const GoogleMark = ({ px }: { px: number }) => (
  <svg width={px} height={px} viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
  </svg>
);

const MicrosoftMark = ({ px }: { px: number }) => (
  <svg width={px} height={px} viewBox="0 0 23 23" aria-hidden="true">
    <path fill="#f35325" d="M1 1h10v10H1z"/>
    <path fill="#81bc06" d="M12 1h10v10H12z"/>
    <path fill="#05a6f0" d="M1 12h10v10H1z"/>
    <path fill="#ffba08" d="M12 12h10v10H12z"/>
  </svg>
);

const AmazonMark = ({ px }: { px: number }) => (
  <svg width={px} height={px} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <text x="0" y="18" fontSize="12" fontWeight="900" fill="#ff9900" fontFamily="Arial">a</text>
    <path d="M2 17c4.5 2 9.5 2 14 0" stroke="#ff9900" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);

const TextMark = ({ text, color, px }: { text: string; color: string; px: number }) => (
  <div className="job-card-text-logo" style={{ color, fontSize: px }} aria-hidden="true">{text}</div>
);

const INITIAL_COLORS = ['#5846f6', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6'];

/** A known company's mark, or a tinted initial for any other company. Decorative: the company
 *  name is always shown as text next to it, so screen readers skip the mark itself. */
const CompanyLogo: React.FC<CompanyLogoProps> = ({ name, size = 28 }) => {
  const scale = size / 28;
  const n = (name || '').toLowerCase();
  if (n.includes('google')) return <GoogleMark px={Math.round(30 * scale)} />;
  if (n.includes('microsoft')) return <MicrosoftMark px={Math.round(26 * scale)} />;
  if (n.includes('amazon')) return <AmazonMark px={Math.round(28 * scale)} />;
  if (n.includes('tcs')) return <TextMark text="tcs" color="#e51937" px={Math.round(13 * scale)} />;
  if (n.includes('infosys')) return <TextMark text="Infosys" color="#007cc3" px={Math.round(11 * scale)} />;
  if (n.includes('deloitte')) return <TextMark text="Deloitte." color="#86BC25" px={Math.round(11 * scale)} />;

  const initial = (name || '').trim().charAt(0).toUpperCase() || '?';
  const color = INITIAL_COLORS[initial.charCodeAt(0) % INITIAL_COLORS.length];
  const box = Math.round(32 * scale);
  return (
    <div className="job-card-default-logo" style={{ background: `${color}22`, width: box, height: box }} aria-hidden="true">
      <span style={{ fontWeight: 800, fontSize: Math.round(16 * scale), color }}>{initial}</span>
    </div>
  );
};

export default CompanyLogo;
