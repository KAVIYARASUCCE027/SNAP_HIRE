import { apiClient } from './client';
import type { QuestionOption, QuestionType, TemplateStatus } from './assessmentService';
import type {
  AssignmentStatus, AttemptStatus, CandidateAnswer, CandidateAssignment, CodeEvaluation,
  ProctoringEventType, ProctoringSeverity, SubmissionType,
} from './assessmentAttemptService';

/** Recruiter/admin: assigning assessments to selected candidates, and the live proctoring monitor. */

export interface BulkAssignRequest {
  templateId: string;
  applicationIds: string[];
  scheduledStart: string;
  expiryTime: string;
  maxAttempts?: number;
}

export interface BulkAssignOutcome {
  applicationId: string;
  success: boolean;
  assignment?: CandidateAssignment;
  errorCode?: 'NOT_FOUND' | 'FORBIDDEN' | 'NOT_ELIGIBLE' | string;
  errorMessage?: string;
}

export type FeedStatus = 'LIVE' | 'STALE' | 'OFFLINE';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export interface FrameAnalysis {
  faceCount?: number;
  personCount?: number;
  phoneDetected?: boolean;
  gaze?: string;
  identityChecked: boolean;
  identityMatched?: boolean;
  violationTypes: ProctoringEventType[];
  processingMs?: number;
  analyzedAt: string;
}

export interface MonitorCandidate {
  assignmentId: string;
  applicationId: string;
  candidateId: string;
  candidateName?: string;
  candidateEmail?: string;
  assignmentStatus: AssignmentStatus;
  scheduledStart: string;
  expiryTime: string;
  attemptsUsed: number;
  maxAttempts: number;
  attempt?: {
    attemptId: string;
    attemptNumber: number;
    status: AttemptStatus;
    startedAt?: string;
    scheduledDeadline?: string;
    submittedAt?: string;
    submissionType?: SubmissionType;
    remainingSeconds?: number;
    answeredCount: number;
    totalQuestions: number;
    autoScore?: number;
    autoGradableMarks?: number;
    pendingManualReviewCount?: number;
    terminationReason?: string;
  };
  proctoring?: {
    verificationCompleted: boolean;
    identityVerificationAvailable: boolean;
    feedStatus: FeedStatus;
    lastFrameAt?: string;
    framesAnalyzed: number;
    violationCount: number;
    riskScore: number;
    riskLevel: RiskLevel;
    violationCounts: Partial<Record<ProctoringEventType, number>>;
    lastAnalysis?: FrameAnalysis;
  };
}

export interface MonitorOverview {
  templateId: string;
  title: string;
  templateStatus: TemplateStatus;
  durationMinutes?: number;
  totalQuestions: number;
  totalMarks: number;
  frameIntervalSeconds: number;
  serverTime: string;
  summary: { assigned: number; notStarted: number; verifying: number; live: number; completed: number; terminated: number; flagged: number };
  candidates: MonitorCandidate[];
}

export interface ProctoringEvent {
  eventId: string;
  type: ProctoringEventType;
  severity: ProctoringSeverity;
  source: 'AI' | 'BROWSER' | 'RECRUITER' | 'SYSTEM';
  message: string;
  evidenceId?: string;
  occurredAt: string;
}

export interface QuestionReview {
  questionId: string;
  sectionTitle: string;
  title: string;
  description?: string;
  type: QuestionType;
  marks: number;
  outcome: 'CORRECT' | 'PARTIALLY_CORRECT' | 'INCORRECT' | 'UNANSWERED' | 'PENDING_REVIEW';
  awardedMarks?: number;
  answer?: CandidateAnswer;
  /** Coding/debugging: the judged code, every case including hidden ones. */
  codeEvaluation?: CodeEvaluation;
  options: QuestionOption[];
  gradingGuidance?: string;
}

export interface MonitorAttemptDetail {
  templateId: string;
  templateTitle: string;
  totalMarks: number;
  candidate: MonitorCandidate;
  referenceEvidenceId?: string;
  events: ProctoringEvent[];
  questionReviews: QuestionReview[];
}

export interface Evidence {
  evidenceId: string;
  kind: 'REFERENCE' | 'VIOLATION' | 'LATEST';
  capturedAt: string;
  dataUrl: string;
}

export interface ApplicationAssignmentSummary {
  applicationId: string;
  assignmentId: string;
  templateId: string;
  templateTitle?: string;
  status: AssignmentStatus;
  scheduledStart?: string;
  expiryTime?: string;
}

export const proctoringMonitorService = {
  bulkAssign: async (request: BulkAssignRequest): Promise<BulkAssignOutcome[]> =>
    (await apiClient.post<BulkAssignOutcome[]>('/assessments/assignments/bulk', request)).data,

  overview: async (templateId: string): Promise<MonitorOverview> =>
    (await apiClient.get<MonitorOverview>(`/assessments/monitor/templates/${templateId}`)).data,

  attemptDetail: async (attemptId: string): Promise<MonitorAttemptDetail> =>
    (await apiClient.get<MonitorAttemptDetail>(`/assessments/monitor/attempts/${attemptId}`)).data,

  latestSnapshot: async (attemptId: string): Promise<Evidence> =>
    (await apiClient.get<Evidence>(`/assessments/monitor/attempts/${attemptId}/snapshot`)).data,

  evidence: async (evidenceId: string): Promise<Evidence> =>
    (await apiClient.get<Evidence>(`/assessments/monitor/evidence/${evidenceId}`)).data,

  sendWarning: async (attemptId: string, message: string): Promise<ProctoringEvent> =>
    (await apiClient.post<ProctoringEvent>(`/assessments/monitor/attempts/${attemptId}/warnings`, { message })).data,

  terminate: async (attemptId: string, reason: string): Promise<MonitorCandidate> =>
    (await apiClient.post<MonitorCandidate>(`/assessments/monitor/attempts/${attemptId}/terminate`, { reason })).data,

  /** "Test Assigned" indicator on the recruiter's Applications list — one batched lookup per
   * page of applicants. Spring binds a single comma-joined query value to List<String> fine,
   * so this avoids relying on axios's array-param bracket/repeat serialization. */
  assignmentsByApplication: async (applicationIds: string[]): Promise<ApplicationAssignmentSummary[]> => {
    if (applicationIds.length === 0) return [];
    return (await apiClient.get<ApplicationAssignmentSummary[]>('/assessments/assignments/by-application', {
      params: { applicationIds: applicationIds.join(',') },
    })).data;
  },
};

export const EVENT_LABELS: Record<ProctoringEventType, string> = {
  NO_FACE: 'No face',
  MULTIPLE_PERSONS: 'Multiple people',
  PHONE_DETECTED: 'Phone detected',
  LOOKING_AWAY: 'Looking away',
  FACE_MISMATCH: 'Face mismatch',
  TAB_SWITCH: 'Tab switch',
  WINDOW_BLUR: 'Window unfocused',
  FULLSCREEN_EXIT: 'Left full screen',
  COPY_PASTE: 'Copy / paste',
  CAMERA_UNAVAILABLE: 'Camera off',
  MICROPHONE_UNAVAILABLE: 'Microphone off',
  NOISE_DETECTED: 'Talking / noise',
  RECRUITER_WARNING: 'Warning sent',
  ATTEMPT_TERMINATED: 'Terminated',
};
