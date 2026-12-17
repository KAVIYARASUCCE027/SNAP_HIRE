import { apiClient } from './client';
import type { CodeEvaluation } from './assessmentAttemptService';

export type TemplateStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type QuestionType = 'CODING' | 'SINGLE_CHOICE' | 'MULTIPLE_SELECT' | 'SQL' | 'DEBUGGING' | 'DESCRIPTIVE';
export type QuestionDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type ExecutionMode = 'FUNCTION_BASED' | 'STANDARD_INPUT';

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface CodingExample {
  input?: string;
  output?: string;
  explanation?: string;
}

export interface TestCase {
  testCaseId: string;
  hidden: boolean;
  input?: string;
  expectedOutput?: string;
  explanation?: string;
  marks: number;
}

export interface CodingProblem {
  problemStatement?: string;
  inputFormat?: string;
  outputFormat?: string;
  constraints?: string;
  examples: CodingExample[];
  explanation?: string;
  difficulty?: QuestionDifficulty;
  tags: string[];
  executionMode?: ExecutionMode;
  starterCode: Record<string, string>;
  allowedLanguages: string[];
  testCases: TestCase[];
  timeLimitMs?: number;
  memoryLimitMb?: number;
  partialScoringEnabled: boolean;
}

export interface SqlProblem {
  problemStatement?: string;
  schemaScript?: string;
  seedDataScript?: string;
  expectedResultQuery?: string;
  resultOrderMatters: boolean;
  timeLimitMs?: number;
}

export interface QuestionOption {
  optionId: string;
  text: string;
  correct: boolean;
  order: number;
}

export interface AssessmentQuestion {
  questionId: string;
  type: QuestionType;
  order: number;
  title: string;
  description?: string;
  marks: number;
  negativeMarks: number;
  difficulty?: QuestionDifficulty;
  tags: string[];
  codingProblem?: CodingProblem;
  sqlProblem?: SqlProblem;
  options: QuestionOption[];
  gradingGuidance?: string;
}

export interface AssessmentSection {
  sectionId: string;
  title: string;
  description?: string;
  order: number;
  questions: AssessmentQuestion[];
}

export interface AssessmentTemplate {
  templateId: string;
  recruiterId: string;
  jobId?: string;
  title: string;
  description?: string;
  instructions?: string;
  status: TemplateStatus;
  durationMinutes?: number;
  allowedLanguages: string[];
  randomizeQuestions: boolean;
  randomizeMcqOptions: boolean;
  defaultMaxAttempts: number;
  sections: AssessmentSection[];
  totalMarks: number;
  totalQuestionCount: number;
  hasAssignments: boolean;
  /** True when the template can no longer be edited (archived OR has real assignments) — the
   * frontend must treat this as informational only, since the backend independently re-enforces
   * it on every mutating call regardless of what this flag said a moment ago. */
  locked: boolean;
  createdAt: string;
  updatedAt: string;
  publishedAt?: string;
  archivedAt?: string;
}

export interface AssessmentTemplateSummary {
  templateId: string;
  title: string;
  jobId?: string;
  status: TemplateStatus;
  totalQuestionCount: number;
  totalMarks: number;
  durationMinutes?: number;
  hasAssignments: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TemplateSortField = 'title' | 'status' | 'totalMarks' | 'createdAt' | 'updatedAt';

export interface ListMineParams {
  page?: number;
  size?: number;
  search?: string;
  status?: TemplateStatus;
  sort?: TemplateSortField;
  direction?: 'asc' | 'desc';
}

/** A structured, itemized publish-validation failure from the backend — see
 * GlobalExceptionHandler's ASSESSMENT_NOT_ELIGIBLE code. The backend returns every violation
 * joined into one message string (not a list) — parsePublishErrors below splits it back apart for
 * per-item display, since the backend is the sole source of truth for what's wrong; nothing here
 * re-derives or duplicates that validation logic. */
export interface PublishValidationError {
  message: string;
  items: string[];
}

const CODE_PREFIX = 'Cannot publish this template: ';

export const parsePublishError = (err: any): PublishValidationError | null => {
  const code = err?.response?.data?.code;
  const message: string | undefined = err?.response?.data?.message;
  if (code !== 'ASSESSMENT_NOT_ELIGIBLE' || !message) return null;
  const body = message.startsWith(CODE_PREFIX) ? message.slice(CODE_PREFIX.length) : message;
  // Backend joins each item with a single space after a trailing period — split back into
  // sentences for a per-item list. Best-effort: if the message doesn't look like our own
  // publish-validation format, just show it as one item rather than mangling it.
  const items = body.split(/(?<=\.)\s+(?=[A-Z'])/).map(s => s.trim()).filter(Boolean);
  return { message: body, items: items.length > 0 ? items : [body] };
};

export interface CreateTemplateRequest {
  title: string;
  description?: string;
  instructions?: string;
  jobId?: string;
  durationMinutes?: number;
  allowedLanguages?: string[];
  randomizeQuestions?: boolean;
  randomizeMcqOptions?: boolean;
  defaultMaxAttempts?: number;
}

export type UpdateTemplateRequest = Required<Pick<CreateTemplateRequest, 'title'>> & CreateTemplateRequest;

export interface SectionRequest {
  title: string;
  description?: string;
}

export interface ReorderRequest {
  orderedIds: string[];
}

export interface QuestionOptionRequest {
  optionId?: string;
  text: string;
  correct: boolean;
}

export interface CodingProblemRequest {
  problemStatement?: string;
  inputFormat?: string;
  outputFormat?: string;
  constraints?: string;
  examples?: CodingExample[];
  explanation?: string;
  difficulty?: QuestionDifficulty;
  tags?: string[];
  executionMode?: ExecutionMode;
  starterCode?: Record<string, string>;
  allowedLanguages?: string[];
  timeLimitMs?: number;
  memoryLimitMb?: number;
  partialScoringEnabled?: boolean;
}

export interface SqlProblemRequest {
  problemStatement?: string;
  schemaScript?: string;
  seedDataScript?: string;
  expectedResultQuery?: string;
  resultOrderMatters?: boolean;
  timeLimitMs?: number;
}

export interface QuestionRequest {
  type: QuestionType;
  title: string;
  description?: string;
  marks?: number;
  negativeMarks?: number;
  difficulty?: QuestionDifficulty;
  tags?: string[];
  codingProblem?: CodingProblemRequest;
  sqlProblem?: SqlProblemRequest;
  options?: QuestionOptionRequest[];
  gradingGuidance?: string;
}

export interface TestCaseRequest {
  hidden: boolean;
  input?: string;
  expectedOutput?: string;
  explanation?: string;
  marks?: number;
}

const base = '/assessments/templates';

export const assessmentService = {
  create: async (request: CreateTemplateRequest): Promise<AssessmentTemplate> =>
    (await apiClient.post<AssessmentTemplate>(base, request)).data,

  /**
   * All filtering/sorting/pagination happens server-side (assessment-service's GET /mine) —
   * status/search/sort are real query params the backend applies against the full dataset, not a
   * client-side filter over one fetched page. `status`/`search` are omitted from the request
   * entirely when undefined (axios drops undefined params), so "no filter" and "ALL" are the same
   * wire request rather than the backend needing to special-case an "ALL" sentinel value.
   */
  listMine: async (params: ListMineParams = {}): Promise<PageResponse<AssessmentTemplateSummary>> =>
    (await apiClient.get<PageResponse<AssessmentTemplateSummary>>(`${base}/mine`, {
      params: { page: 0, size: 20, sort: 'updatedAt', direction: 'desc', ...params },
    })).data,

  get: async (templateId: string): Promise<AssessmentTemplate> =>
    (await apiClient.get<AssessmentTemplate>(`${base}/${templateId}`)).data,

  update: async (templateId: string, request: UpdateTemplateRequest): Promise<AssessmentTemplate> =>
    (await apiClient.put<AssessmentTemplate>(`${base}/${templateId}`, request)).data,

  publish: async (templateId: string): Promise<AssessmentTemplate> =>
    (await apiClient.post<AssessmentTemplate>(`${base}/${templateId}/publish`)).data,

  archive: async (templateId: string): Promise<AssessmentTemplate> =>
    (await apiClient.post<AssessmentTemplate>(`${base}/${templateId}/archive`)).data,

  clone: async (templateId: string): Promise<AssessmentTemplate> =>
    (await apiClient.post<AssessmentTemplate>(`${base}/${templateId}/clone`)).data,

  addSection: async (templateId: string, request: SectionRequest): Promise<AssessmentTemplate> =>
    (await apiClient.post<AssessmentTemplate>(`${base}/${templateId}/sections`, request)).data,

  updateSection: async (templateId: string, sectionId: string, request: SectionRequest): Promise<AssessmentTemplate> =>
    (await apiClient.put<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}`, request)).data,

  deleteSection: async (templateId: string, sectionId: string): Promise<AssessmentTemplate> =>
    (await apiClient.delete<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}`)).data,

  reorderSections: async (templateId: string, request: ReorderRequest): Promise<AssessmentTemplate> =>
    (await apiClient.put<AssessmentTemplate>(`${base}/${templateId}/sections/reorder`, request)).data,

  addQuestion: async (templateId: string, sectionId: string, request: QuestionRequest): Promise<AssessmentTemplate> =>
    (await apiClient.post<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}/questions`, request)).data,

  updateQuestion: async (templateId: string, sectionId: string, questionId: string, request: QuestionRequest): Promise<AssessmentTemplate> =>
    (await apiClient.put<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}/questions/${questionId}`, request)).data,

  deleteQuestion: async (templateId: string, sectionId: string, questionId: string): Promise<AssessmentTemplate> =>
    (await apiClient.delete<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}/questions/${questionId}`)).data,

  reorderQuestions: async (templateId: string, sectionId: string, request: ReorderRequest): Promise<AssessmentTemplate> =>
    (await apiClient.put<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}/questions/reorder`, request)).data,

  addTestCase: async (templateId: string, sectionId: string, questionId: string, request: TestCaseRequest): Promise<AssessmentTemplate> =>
    (await apiClient.post<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}/questions/${questionId}/test-cases`, request)).data,

  updateTestCase: async (templateId: string, sectionId: string, questionId: string, testCaseId: string, request: TestCaseRequest): Promise<AssessmentTemplate> =>
    (await apiClient.put<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}/questions/${questionId}/test-cases/${testCaseId}`, request)).data,

  deleteTestCase: async (templateId: string, sectionId: string, questionId: string, testCaseId: string): Promise<AssessmentTemplate> =>
    (await apiClient.delete<AssessmentTemplate>(`${base}/${templateId}/sections/${sectionId}/questions/${questionId}/test-cases/${testCaseId}`)).data,

  /** Judges a reference solution against every test case, hidden ones included, as a candidate's submission would be. Nothing is stored. */
  testRunCode: async (templateId: string, sectionId: string, questionId: string, request: { language: string; code: string }): Promise<CodeEvaluation> =>
    (await apiClient.post<CodeEvaluation>(`${base}/${templateId}/sections/${sectionId}/questions/${questionId}/run`, request)).data,
};
