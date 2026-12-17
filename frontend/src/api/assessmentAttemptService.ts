import { apiClient } from './client';
import type { PageResponse, QuestionDifficulty, QuestionType, ExecutionMode } from './assessmentService';

/**
 * Candidate side of taking a proctored assessment (assessment-service AssessmentAttemptController).
 * Every question shape here is the backend's candidate-safe view — correct options, hidden test
 * cases, reference SQL and grading guidance never reach these endpoints.
 */

export type AssignmentStatus =
  | 'ASSIGNED' | 'AVAILABLE' | 'VERIFICATION_PENDING' | 'IN_PROGRESS'
  | 'SUBMITTED' | 'AUTO_SUBMITTED' | 'EXPIRED' | 'EVALUATED' | 'CANCELLED' | 'TERMINATED';

export type AttemptStatus = 'NOT_STARTED' | 'ACTIVE' | 'SUBMITTING' | 'SUBMITTED' | 'EVALUATING' | 'EVALUATED' | 'TERMINATED';
export type SubmissionType = 'CANDIDATE' | 'TIME_EXPIRED' | 'TERMINATED';

export type BrowserEventType =
  | 'TAB_SWITCH' | 'WINDOW_BLUR' | 'FULLSCREEN_EXIT' | 'COPY_PASTE' | 'CAMERA_UNAVAILABLE'
  | 'MICROPHONE_UNAVAILABLE' | 'NOISE_DETECTED';
export type ProctoringEventType =
  | 'NO_FACE' | 'MULTIPLE_PERSONS' | 'PHONE_DETECTED' | 'LOOKING_AWAY' | 'FACE_MISMATCH'
  | BrowserEventType | 'RECRUITER_WARNING' | 'ATTEMPT_TERMINATED';
export type ProctoringSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export interface CandidateAssignment {
  assignmentId: string;
  templateId: string;
  templateTitle?: string;
  jobId: string;
  jobTitle?: string;
  applicationId: string;
  status: AssignmentStatus;
  scheduledStart: string;
  expiryTime: string;
  maxAttempts: number;
  attemptsUsed: number;
  resultReleased: boolean;
  durationMinutes?: number;
  questionCount?: number;
  allowedLanguages?: string[];
  instructions?: string;
  createdAt: string;
}

export interface CandidateOption {
  optionId: string;
  text: string;
  order: number;
}

export interface CandidateQuestion {
  questionId: string;
  type: QuestionType;
  order: number;
  title: string;
  description?: string;
  marks: number;
  negativeMarks: number;
  difficulty?: QuestionDifficulty;
  tags: string[];
  codingProblem?: {
    problemStatement?: string;
    inputFormat?: string;
    outputFormat?: string;
    constraints?: string;
    examples: { input?: string; output?: string; explanation?: string }[];
    executionMode?: ExecutionMode;
    starterCode: Record<string, string>;
    allowedLanguages: string[];
    sampleTestCases: { testCaseId: string; input?: string; expectedOutput?: string; explanation?: string }[];
    /** The question's own limits (C++ budget); other languages get more, see the backend's CodeLanguage. */
    timeLimitMs?: number;
    memoryLimitMb?: number;
  };
  sqlProblem?: { problemStatement?: string; schemaScript?: string; seedDataScript?: string };
  options: CandidateOption[];
}

export interface CandidateAnswer {
  selectedOptionIds: string[];
  textAnswer?: string;
  code?: string;
  language?: string;
  savedAt?: string;
}

/** The judge's verdict on one test case, or a whole run (its first failing case). */
export type CodeVerdict =
  | 'ACCEPTED' | 'WRONG_ANSWER' | 'TIME_LIMIT_EXCEEDED' | 'MEMORY_LIMIT_EXCEEDED' | 'OUTPUT_LIMIT_EXCEEDED'
  | 'RUNTIME_ERROR' | 'COMPILATION_ERROR' | 'INTERNAL_ERROR';

export interface TestCaseRunResult {
  /** Absent for a run of the candidate's own custom input. */
  testCaseId?: string;
  hidden: boolean;
  verdict: CodeVerdict;
  /** Output matched. Never true for custom input, which has no expected output. */
  passed: boolean;
  /** Absent for hidden cases: candidates only learn whether those passed. */
  input?: string;
  expectedOutput?: string;
  actualOutput?: string;
  errorOutput?: string;
  timeMs?: number;
  memoryKb?: number;
  weight: number;
}

/** A "Run" (sample cases + custom input, nothing stored) or a "Submit" (every case, stored). */
export interface CodeRunResult {
  questionId: string;
  language: string;
  verdict?: CodeVerdict;
  passedCount: number;
  totalCount: number;
  compileOutput?: string;
  results: TestCaseRunResult[];
  customResult?: TestCaseRunResult;
  /** Submissions only. */
  evaluatedAt?: string;
  /** Submissions: false when the code couldn't be judged yet (it is judged again at the end). */
  complete: boolean;
  /** Stored submissions: whether it judged the code currently saved. */
  current?: boolean;
}

export interface CodeRunRequest {
  language: string;
  code: string;
  customInput?: string;
}

/** Recruiter-facing: code judged against every case, hidden ones shown in full. */
export interface CodeEvaluation {
  language: string;
  verdict?: CodeVerdict;
  passedCount: number;
  totalCount: number;
  passedWeight: number;
  totalWeight: number;
  compileOutput?: string;
  results: TestCaseRunResult[];
  evaluatedAt?: string;
  /** False when the runner couldn't judge it: the question is left for manual review. */
  complete: boolean;
}

export interface WorkspaceQuestion {
  sectionId: string;
  sectionTitle: string;
  question: CandidateQuestion;
}

export interface AttemptWorkspace {
  attemptId: string;
  assignmentId: string;
  templateTitle: string;
  instructions?: string;
  status: AttemptStatus;
  attemptNumber: number;
  maxAttempts: number;
  durationMinutes?: number;
  consentGiven: boolean;
  verificationCompleted: boolean;
  startedAt?: string;
  scheduledDeadline?: string;
  remainingSeconds?: number;
  serverTime: string;
  questions: WorkspaceQuestion[];
  answers: Record<string, CandidateAnswer>;
  /** questionId -> latest "Submit" of a coding/debugging question. */
  codeSubmissions?: Record<string, CodeRunResult>;
  totalQuestions: number;
  proctoring: { frameIntervalSeconds: number; identityVerificationAvailable: boolean };
  submittedAt?: string;
  submissionType?: SubmissionType;
  terminationReason?: string;
}

export interface SaveAnswerRequest {
  questionId: string;
  selectedOptionIds?: string[];
  textAnswer?: string;
  code?: string;
  language?: string;
}

export interface ReferenceVerification {
  accepted: boolean;
  reason?: string;
  identityVerificationAvailable: boolean;
}

export interface ProctoringFeedback {
  attemptStatus: AttemptStatus;
  remainingSeconds?: number;
  terminated: boolean;
  terminationReason?: string;
  violations: { type: ProctoringEventType; severity: ProctoringSeverity; message: string }[];
  recruiterWarnings: string[];
}

export interface AttemptSubmission {
  attemptId: string;
  status: AttemptStatus;
  submissionType?: SubmissionType;
  submittedAt?: string;
  answeredCount: number;
  totalQuestions: number;
  terminationReason?: string;
}

export const assessmentAttemptService = {
  myAssignments: async (page = 0, size = 50): Promise<PageResponse<CandidateAssignment>> =>
    (await apiClient.get<PageResponse<CandidateAssignment>>('/assessments/assignments/me', { params: { page, size } })).data,

  getAssignment: async (assignmentId: string): Promise<CandidateAssignment> =>
    (await apiClient.get<CandidateAssignment>(`/assessments/assignments/${assignmentId}`)).data,

  /** Creates the attempt (timer not yet running) or resumes the one already open. */
  startOrResume: async (assignmentId: string, consentGiven: boolean): Promise<AttemptWorkspace> =>
    (await apiClient.post<AttemptWorkspace>(`/assessments/assignments/${assignmentId}/attempts`, { consentGiven })).data,

  verifyIdentity: async (attemptId: string, image: string): Promise<ReferenceVerification> =>
    (await apiClient.post<ReferenceVerification>(`/assessments/attempts/${attemptId}/proctoring/reference`, { image })).data,

  /** Starts the server-side timer. */
  begin: async (attemptId: string): Promise<AttemptWorkspace> =>
    (await apiClient.post<AttemptWorkspace>(`/assessments/attempts/${attemptId}/begin`)).data,

  getWorkspace: async (attemptId: string): Promise<AttemptWorkspace> =>
    (await apiClient.get<AttemptWorkspace>(`/assessments/attempts/${attemptId}`)).data,

  saveAnswer: async (attemptId: string, request: SaveAnswerRequest): Promise<{ questionId: string; savedAt: string; remainingSeconds: number }> =>
    (await apiClient.put(`/assessments/attempts/${attemptId}/answers`, request)).data,

  submit: async (attemptId: string): Promise<AttemptSubmission> =>
    (await apiClient.post<AttemptSubmission>(`/assessments/attempts/${attemptId}/submit`)).data,

  /** Runs code against the question's sample cases (and custom input, if given). Nothing is saved or scored. */
  runCode: async (attemptId: string, questionId: string, request: CodeRunRequest): Promise<CodeRunResult> =>
    (await apiClient.post<CodeRunResult>(`/assessments/attempts/${attemptId}/questions/${questionId}/run`, request)).data,

  /** Saves the code as the answer and judges it against every test case, hidden ones included. */
  submitCode: async (attemptId: string, questionId: string, request: Omit<CodeRunRequest, 'customInput'>): Promise<CodeRunResult> =>
    (await apiClient.post<CodeRunResult>(`/assessments/attempts/${attemptId}/questions/${questionId}/submit`, request)).data,

  sendFrame: async (attemptId: string, image: string): Promise<ProctoringFeedback> =>
    (await apiClient.post<ProctoringFeedback>(`/assessments/attempts/${attemptId}/proctoring/frames`, { image })).data,

  reportEvent: async (attemptId: string, type: BrowserEventType, detail?: string): Promise<ProctoringFeedback> =>
    (await apiClient.post<ProctoringFeedback>(`/assessments/attempts/${attemptId}/proctoring/events`, { type, detail })).data,
};
