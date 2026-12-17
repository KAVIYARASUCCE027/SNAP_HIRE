/**
 * Shared display formatting, so every screen shows dates, statuses, pay and experience the same
 * way instead of each page hand-rolling its own (which had drifted into a mix of "11/13/2026",
 * "13 Nov 2026", raw "UNDER_REVIEW" enums, and invented fallback values for missing data).
 */

type DateInput = string | number | Date | null | undefined;

const DATE_OPTIONS: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
const TIME_OPTIONS: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };

/** Current time in ms. Rendering "this week" / "upcoming" style views genuinely depends on it. */
export const nowMs = (): number => Date.now();

export const toDate = (value: DateInput): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** "13 Nov 2026" (in the viewer's locale order). */
export const formatDate = (value: DateInput, fallback = '—'): string => {
  const date = toDate(value);
  return date ? date.toLocaleDateString(undefined, DATE_OPTIONS) : fallback;
};

/** "10:30 AM" */
export const formatTime = (value: DateInput, fallback = '—'): string => {
  const date = toDate(value);
  return date ? date.toLocaleTimeString(undefined, TIME_OPTIONS) : fallback;
};

/** "13 Nov 2026, 10:30 AM" */
export const formatDateTime = (value: DateInput, fallback = '—'): string => {
  const date = toDate(value);
  return date ? `${formatDate(date)}, ${formatTime(date)}` : fallback;
};

/** "Just now", "5 min ago", "3 hours ago", "Yesterday", "4 days ago", "2 weeks ago", then the date. */
export const formatRelativeTime = (value: DateInput, now: number = Date.now()): string => {
  const date = toDate(value);
  if (!date) return '';
  const seconds = Math.round((now - date.getTime()) / 1000);
  if (seconds < 0) return formatDate(date);
  if (seconds < 60) return 'Just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
  }
  return formatDate(date);
};

export const isSameMonth = (value: DateInput, reference: Date = new Date()): boolean => {
  const date = toDate(value);
  return !!date && date.getFullYear() === reference.getFullYear() && date.getMonth() === reference.getMonth();
};

/** Greeting for the viewer's local time of day. */
export const timeOfDayGreeting = (date: Date = new Date()): string => {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

const ACRONYMS = new Set(['HR', 'QA', 'AI', 'UI', 'UX', 'SQL', 'MCQ', 'ATS', 'API', 'CEO', 'CTO']);

/** "UNDER_REVIEW" → "Under Review", "SYSTEM_DESIGN" → "System Design", "HR" → "HR". */
export const humanize = (value: string | null | undefined, fallback = ''): string => {
  if (!value) return fallback;
  return value
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => {
      const upper = word.toUpperCase();
      if (ACRONYMS.has(upper)) return upper;
      return upper.charAt(0) + upper.slice(1).toLowerCase();
    })
    .join(' ');
};

const APPLICATION_STATUS_LABELS: Record<string, string> = {
  SUBMITTED: 'Applied',
  UNDER_REVIEW: 'Under Review',
  SHORTLISTED: 'Shortlisted',
  HIRED: 'Hired',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

/** Candidate-facing label for an application status ("SUBMITTED" reads as "Applied"). */
export const formatApplicationStatus = (status: string | null | undefined): string =>
  (status && APPLICATION_STATUS_LABELS[status]) || humanize(status, 'Unknown');

const EMPLOYMENT_TYPE_LABELS: Record<string, string> = {
  FULL_TIME: 'Full-time',
  PART_TIME: 'Part-time',
  CONTRACT: 'Contract',
  INTERNSHIP: 'Internship',
};

export const formatEmploymentType = (value: string | null | undefined): string =>
  value ? EMPLOYMENT_TYPE_LABELS[value.toUpperCase()] ?? humanize(value) : '';

const WORK_MODE_LABELS: Record<string, string> = { REMOTE: 'Remote', HYBRID: 'Hybrid', ON_SITE: 'On-site', ONSITE: 'On-site' };

export const formatWorkMode = (value: string | null | undefined): string =>
  value ? WORK_MODE_LABELS[value.toUpperCase()] ?? humanize(value) : '';

const isNumber = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** "Fresher", "2 years", "0–2 years", "3+ years" — or '' when the posting gives no range. */
export const formatExperience = (min: number | null | undefined, max: number | null | undefined): string => {
  const lo = isNumber(min) ? min : null;
  const hi = isNumber(max) ? max : null;
  if (lo === null && hi === null) return '';
  if ((lo ?? 0) === 0 && (hi ?? 0) === 0) return 'Fresher';
  if (hi === null || hi === 0 || hi < (lo ?? 0)) return `${lo}+ years`;
  if (lo === hi) return `${hi} ${hi === 1 ? 'year' : 'years'}`;
  return `${lo ?? 0}–${hi} years`;
};

const CURRENCY_SYMBOLS: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', AED: 'AED ', SGD: 'S$' };

const oneDecimal = (n: number): string => String(Math.round(n * 10) / 10);

/**
 * Annual pay range: rupees in lakhs/crores the way Indian postings quote them ("₹15L – ₹25L PA"),
 * other currencies in K/M ("$80K – $120K / yr"). Returns '' when the posting doesn't disclose pay —
 * callers show their own "not disclosed" text rather than an invented range.
 */
export const formatSalaryRange = (
  min: number | null | undefined,
  max: number | null | undefined,
  currency?: string | null,
): string => {
  const lo = isNumber(min) && min > 0 ? min : null;
  const hi = isNumber(max) && max > 0 ? max : null;
  if (lo === null && hi === null) return '';

  const code = (currency || '₹').trim().toUpperCase();
  const isRupee = code === '₹' || code === 'INR' || code === 'RS' || code === 'RS.';
  const symbol = isRupee ? '₹' : CURRENCY_SYMBOLS[code] ?? (code.length <= 1 ? code : `${code} `);

  const amount = (n: number): string => {
    if (isRupee) {
      if (n >= 1e7) return `₹${oneDecimal(n / 1e7)}Cr`;
      if (n >= 1e5) return `₹${oneDecimal(n / 1e5)}L`;
      return `₹${n.toLocaleString('en-IN')}`;
    }
    if (n >= 1e6) return `${symbol}${oneDecimal(n / 1e6)}M`;
    if (n >= 1e3) return `${symbol}${oneDecimal(n / 1e3)}K`;
    return `${symbol}${n}`;
  };

  let range: string;
  if (lo !== null && hi !== null) range = lo === hi ? amount(lo) : `${amount(lo)} – ${amount(hi)}`;
  else if (lo !== null) range = `From ${amount(lo)}`;
  else range = `Up to ${amount(hi as number)}`;

  return isRupee ? `${range} PA` : `${range} / yr`;
};

/** Enum values that older notifications embedded verbatim (application statuses, interview round
 *  types, proctoring alert types). Deliberately a closed list, so real acronyms like "SQL" or "AWS"
 *  in a job title are never touched. */
const NOTIFICATION_ENUM_WORDS = new Set([
  'SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'REJECTED', 'HIRED', 'WITHDRAWN',
  'TECHNICAL', 'CODING', 'MANAGERIAL', 'BEHAVIORAL', 'SYSTEM_DESIGN', 'CULTURAL', 'FINAL',
  'MULTIPLE_PERSONS', 'PHONE_DETECTED', 'FACE_MISMATCH', 'CAMERA_UNAVAILABLE', 'ATTEMPT_TERMINATED',
]);

/**
 * Notifications stored before notification-service wrote readable text say things like "Your
 * application status is now UNDER_REVIEW." — show those enum names as words ("under review").
 * New notifications already arrive readable and pass through unchanged.
 */
export const tidyNotificationText = (text: string | null | undefined): string =>
  (text ?? '').replace(/\b[A-Z]+(?:_[A-Z]+)*\b/g, (token) =>
    NOTIFICATION_ENUM_WORDS.has(token) ? token.toLowerCase().replace(/_/g, ' ') : token);

/** Share of a total as a whole-number percentage; 0 when the total is 0. */
export const percentOf = (part: number, total: number): number => (total > 0 ? Math.round((part / total) * 100) : 0);
