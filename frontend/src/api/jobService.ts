import { apiClient } from './client';

export interface Job {
  id: string;
  jobId?: string;
  recruiterId: string;
  title: string;
  description: string;
  companyName: string;
  employmentType: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP';
  /** job-service's WorkMode enum spells on-site as ONSITE (no underscore). */
  workMode: 'REMOTE' | 'HYBRID' | 'ONSITE';
  location: string;
  minExperienceYears: number;
  maxExperienceYears: number;
  minSalary: number;
  maxSalary: number;
  experienceMin?: number;
  experienceMax?: number;
  salaryMin?: number;
  salaryMax?: number;
  currency: string;
  skills: string[];
  preferredSkills?: string[];
  responsibilities: string[];
  qualifications: string[];
  /** Deterministically derived server-side from `qualifications` — read-only. */
  requiredDegrees?: string[];
  requiredBranches?: string[];
  status: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'CLOSED' | 'ARCHIVED';
  applicationDeadline: string;
  createdAt: string;
  updatedAt: string;
}

export interface JobSearchRequest {
  keyword?: string;
  location?: string;
  skills?: string[];
  employmentType?: string;
  workMode?: string;
  status?: string;
  page: number;
  size: number;
  sortBy?: string;
  sortDir?: 'ASC' | 'DESC';
}

export interface Page<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  size: number;
  number: number;
}

export const normalizeJob = (job: any): Job => {
  if (!job) return job;
  return {
    ...job,
    id: job.id || job.jobId,
    jobId: job.jobId || job.id,
    minExperienceYears: job.minExperienceYears ?? job.experienceMin ?? 0,
    maxExperienceYears: job.maxExperienceYears ?? job.experienceMax ?? 0,
    minSalary: job.minSalary ?? job.salaryMin ?? 0,
    maxSalary: job.maxSalary ?? job.salaryMax ?? 0,
    experienceMin: job.experienceMin ?? job.minExperienceYears ?? 0,
    experienceMax: job.experienceMax ?? job.maxExperienceYears ?? 0,
    salaryMin: job.salaryMin ?? job.minSalary ?? 0,
    salaryMax: job.salaryMax ?? job.maxSalary ?? 0,
    employmentType: job.employmentType || 'FULL_TIME',
    workMode: job.workMode || 'REMOTE',
    companyName: job.companyName || 'Company',
    currency: job.currency || '₹',
  };
};

export const prepareJobPayload = (job: Partial<Job>): any => {
  const {
    minExperienceYears,
    maxExperienceYears,
    minSalary,
    maxSalary,
    ...rest
  } = job as any;

  return {
    ...rest,
    companyName: job.companyName || 'SnapHire Partner',
    workMode: job.workMode || 'HYBRID',
    experienceMin: job.experienceMin ?? minExperienceYears ?? 0,
    experienceMax: job.experienceMax ?? maxExperienceYears ?? 0,
    salaryMin: job.salaryMin ?? minSalary ?? 0,
    salaryMax: job.salaryMax ?? maxSalary ?? 0,
  };
};

export const jobService = {
  search: async (params: JobSearchRequest): Promise<Page<Job>> => {
    const queryParams: any = { ...params };
    if (params.skills && params.skills.length > 0) {
      queryParams.skills = params.skills.join(',');
    }
    
    const response = await apiClient.get<Page<Job>>('/jobs', { params: queryParams });
    const data = response.data;
    if (data && Array.isArray(data.content)) {
      data.content = data.content.map(normalizeJob);
    }
    return data;
  },

  getJob: async (id: string): Promise<Job> => {
    const response = await apiClient.get<Job>(`/jobs/${id}`);
    return normalizeJob(response.data);
  },

  /**
   * Looks up several postings at once, keyed by the id asked for — e.g. to label a candidate's
   * applications, which application-service returns without job titles. Postings that no longer
   * exist (or can't be reached) are simply left out.
   */
  getJobsByIds: async (ids: string[]): Promise<Record<string, Job>> => {
    const unique = [...new Set(ids.filter(Boolean))];
    const byId: Record<string, Job> = {};
    // A few at a time, so a long application history doesn't fire dozens of requests at once.
    for (let start = 0; start < unique.length; start += 8) {
      const batch = unique.slice(start, start + 8);
      const jobs = await Promise.all(batch.map((id) => jobService.getJob(id).catch(() => null)));
      batch.forEach((id, i) => {
        const job = jobs[i];
        if (job) byId[id] = job;
      });
    }
    return byId;
  },

  getMyJobs: async (page = 0, size = 10): Promise<Page<Job>> => {
    const response = await apiClient.get<Page<Job>>('/jobs/mine', { params: { page, size } });
    const data = response.data;
    if (data && Array.isArray(data.content)) {
      data.content = data.content.map(normalizeJob);
    }
    return data;
  },

  create: async (job: Partial<Job>): Promise<Job> => {
    const payload = prepareJobPayload(job);
    const response = await apiClient.post<Job>('/jobs', payload);
    return normalizeJob(response.data);
  },

  update: async (id: string, job: Partial<Job>): Promise<Job> => {
    const payload = prepareJobPayload(job);
    const response = await apiClient.put<Job>(`/jobs/${id}`, payload);
    return normalizeJob(response.data);
  },

  publish: async (id: string): Promise<Job> => {
    const response = await apiClient.post<Job>(`/jobs/${id}/publish`);
    return normalizeJob(response.data);
  },

  pause: async (id: string): Promise<Job> => {
    const response = await apiClient.post<Job>(`/jobs/${id}/pause`);
    return normalizeJob(response.data);
  },

  close: async (id: string): Promise<Job> => {
    const response = await apiClient.post<Job>(`/jobs/${id}/close`);
    return normalizeJob(response.data);
  },

  archive: async (id: string): Promise<Job> => {
    const response = await apiClient.post<Job>(`/jobs/${id}/archive`);
    return normalizeJob(response.data);
  }
};
