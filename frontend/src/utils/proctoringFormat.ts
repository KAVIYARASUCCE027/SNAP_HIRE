import type { ProctoringEventType, ProctoringSeverity } from '../api/assessmentAttemptService';

/** 75 -> "01:15", 3725 -> "1:02:05". */
export const formatClock = (totalSeconds: number): string => {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const seconds = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
};

export const secondsAgo = (iso: string | undefined, nowMs: number): number | null => {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : Math.max(0, Math.round((nowMs - t) / 1000));
};

export const formatAgo = (seconds: number | null): string => {
  if (seconds === null) return 'never';
  if (seconds < 5) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
};

export const formatDateTime = (iso?: string): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export const EVENT_SEVERITY: Record<ProctoringEventType, ProctoringSeverity> = {
  NO_FACE: 'MEDIUM',
  MULTIPLE_PERSONS: 'HIGH',
  PHONE_DETECTED: 'HIGH',
  LOOKING_AWAY: 'LOW',
  FACE_MISMATCH: 'HIGH',
  TAB_SWITCH: 'MEDIUM',
  WINDOW_BLUR: 'LOW',
  FULLSCREEN_EXIT: 'MEDIUM',
  COPY_PASTE: 'MEDIUM',
  CAMERA_UNAVAILABLE: 'HIGH',
  MICROPHONE_UNAVAILABLE: 'MEDIUM',
  NOISE_DETECTED: 'LOW',
  RECRUITER_WARNING: 'LOW',
  ATTEMPT_TERMINATED: 'HIGH',
};

export const severityChip = (severity: ProctoringSeverity): string =>
  severity === 'HIGH' ? 'chip chip-danger' : severity === 'MEDIUM' ? 'chip chip-warning' : 'chip';
