import { useMemo } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Job } from '../api/jobService';
import useAuthStore from './authStore';

/** Enough of the posting to list it even after it closes or the job service can't be reached. */
export type SavedJobSnapshot = Pick<
  Job,
  | 'id' | 'title' | 'companyName' | 'location' | 'employmentType' | 'workMode'
  | 'minExperienceYears' | 'maxExperienceYears' | 'minSalary' | 'maxSalary' | 'currency'
  | 'skills' | 'createdAt' | 'status' | 'applicationDeadline'
> & { jobId?: string };

export interface SavedJob {
  jobId: string;
  savedAt: string;
  job: SavedJobSnapshot;
}

interface SavedJobsState {
  /** Keyed by user, so two people sharing a browser never see each other's list. */
  byUser: Record<string, SavedJob[]>;
  toggle: (userKey: string, job: Job) => boolean;
  remove: (userKey: string, jobId: string) => void;
}

const jobKey = (job: Pick<Job, 'id' | 'jobId'>): string => job.jobId || job.id;

const snapshotOf = (job: Job): SavedJobSnapshot => ({
  id: jobKey(job),
  jobId: jobKey(job),
  title: job.title,
  companyName: job.companyName,
  location: job.location,
  employmentType: job.employmentType,
  workMode: job.workMode,
  minExperienceYears: job.minExperienceYears,
  maxExperienceYears: job.maxExperienceYears,
  minSalary: job.minSalary,
  maxSalary: job.maxSalary,
  currency: job.currency,
  skills: job.skills || [],
  createdAt: job.createdAt,
  status: job.status,
  applicationDeadline: job.applicationDeadline,
});

/**
 * Saved jobs live in this browser (localStorage) because there is no saved-jobs API yet; before
 * this, "saving" only toggled component state, so every saved job vanished on the next page and
 * the Saved Jobs page could only show fixed sample data.
 */
export const useSavedJobsStore = create<SavedJobsState>()(
  persist(
    (set, get) => ({
      byUser: {},
      toggle: (userKey, job) => {
        const id = jobKey(job);
        const current = get().byUser[userKey] ?? [];
        const alreadySaved = current.some((s) => s.jobId === id);
        const next = alreadySaved
          ? current.filter((s) => s.jobId !== id)
          : [{ jobId: id, savedAt: new Date().toISOString(), job: snapshotOf(job) }, ...current];
        set({ byUser: { ...get().byUser, [userKey]: next } });
        return !alreadySaved;
      },
      remove: (userKey, jobId) => {
        const current = get().byUser[userKey] ?? [];
        set({ byUser: { ...get().byUser, [userKey]: current.filter((s) => s.jobId !== jobId) } });
      },
    }),
    { name: 'snaphire-saved-jobs' },
  ),
);

const NO_SAVED_JOBS: SavedJob[] = [];

/** The signed-in candidate's saved jobs, plus save/unsave helpers. Saving is candidate-only. */
export const useSavedJobs = () => {
  const user = useAuthStore((s) => s.user);
  const userKey = user?.role === 'CANDIDATE' ? user.id || user.email : null;
  const saved = useSavedJobsStore((s) => (userKey ? s.byUser[userKey] ?? NO_SAVED_JOBS : NO_SAVED_JOBS));
  const toggleInStore = useSavedJobsStore((s) => s.toggle);
  const removeFromStore = useSavedJobsStore((s) => s.remove);

  return useMemo(() => {
    const savedIds = new Set(saved.map((s) => s.jobId));
    return {
      /** False for visitors and recruiters — callers prompt them to log in as a candidate instead. */
      canSave: userKey !== null,
      saved,
      isSaved: (jobId: string | undefined) => !!jobId && savedIds.has(jobId),
      /** Returns true when the job is now saved, false when it was removed (or saving isn't possible). */
      toggle: (job: Job): boolean => (userKey ? toggleInStore(userKey, job) : false),
      remove: (jobId: string) => {
        if (userKey) removeFromStore(userKey, jobId);
      },
    };
  }, [saved, userKey, toggleInStore, removeFromStore]);
};
