import { useEffect } from 'react';
import { matchPath, useLocation } from 'react-router-dom';

const SITE_NAME = 'SnapHire';
const DEFAULT_TITLE = `${SITE_NAME} — AI-powered recruitment platform`;

/**
 * Browser-tab titles per route, checked in order (first match wins), so a specific pattern must
 * come before a broader one that would also match it. Keeping every title in one table — rather
 * than a hook call in each page — means a new route only needs one line here to get a real title
 * instead of every tab reading the same generic "SnapHire".
 */
const ROUTE_TITLES: [pattern: string, title: string][] = [
  ['/about', 'About Us'],
  ['/companies', 'Companies'],
  ['/careers', 'Career Resources'],
  ['/terms', 'Terms of Service'],
  ['/privacy', 'Privacy Policy'],
  ['/jobs', 'Find Jobs'],
  ['/jobs/:jobId', 'Job Details'],
  ['/login', 'Candidate Login'],
  ['/login/candidate', 'Candidate Login'],
  ['/login/recruiter', 'Recruiter Login'],
  ['/auth/google/callback', 'Signing in with Google'],
  ['/register', 'Create Your Account'],
  ['/register/candidate', 'Candidate Sign Up'],
  ['/register/recruiter', 'Recruiter Sign Up'],
  ['/forgot-password', 'Forgot Password'],
  ['/verify-otp', 'Verify Code'],
  ['/reset-password', 'Reset Password'],
  ['/unauthorized', 'Access Denied'],

  ['/candidate/dashboard', 'Dashboard'],
  ['/candidate/profile', 'My Profile'],
  ['/candidate/jobs', 'Find Jobs'],
  ['/candidate/jobs/:jobId', 'Job Details'],
  ['/candidate/resume', 'My Resume'],
  ['/candidate/resumes', 'My Resume'],
  ['/candidate/applications', 'My Applications'],
  ['/candidate/applications/:applicationId', 'Application Details'],
  ['/candidate/interviews', 'Interviews'],
  ['/candidate/ai', 'AI Career Assistant'],
  ['/candidate/saved-jobs', 'Saved Jobs'],
  ['/candidate/assessments', 'Assessments'],
  ['/candidate/assessments/:assignmentId/exam', 'Assessment in Progress'],
  ['/candidate/notifications', 'Notifications'],
  ['/candidate/settings', 'Settings'],

  ['/recruiter/dashboard', 'Recruiter Dashboard'],
  ['/recruiter/jobs', 'Job Postings'],
  ['/recruiter/jobs/new', 'Post a Job'],
  ['/recruiter/jobs/create', 'Post a Job'],
  ['/recruiter/jobs/:jobId/edit', 'Edit Job'],
  ['/recruiter/jobs/:jobId/applications', 'Applications'],
  ['/recruiter/applicants', 'Applications'],
  ['/recruiter/applications', 'Applications'],
  ['/recruiter/applications/:applicationId', 'Application Review'],
  ['/recruiter/candidates', 'Applications'],
  ['/recruiter/interviews', 'Interviews'],
  ['/recruiter/assessments', 'Assessments'],
  ['/recruiter/assessments/new', 'New Assessment'],
  ['/recruiter/assessments/:templateId/edit', 'Edit Assessment'],
  ['/recruiter/assessments/:templateId/preview', 'Assessment Preview'],
  ['/recruiter/assessments/:templateId/monitor', 'Live Monitoring'],
  ['/recruiter/talent-search', 'Talent Search'],
  ['/recruiter/messages', 'Messages'],
  ['/recruiter/analytics', 'Analytics'],
  ['/recruiter/company', 'Company Profile'],
  ['/recruiter/billing', 'Billing & Plans'],
  ['/recruiter/notifications', 'Notifications'],
  ['/recruiter/settings', 'Settings'],

  ['/admin/dashboard', 'Admin Dashboard'],
  ['/admin/users', 'Users · Admin'],
  ['/admin/candidates', 'Candidates · Admin'],
  ['/admin/recruiters', 'Recruiters · Admin'],
  ['/admin/jobs', 'Jobs · Admin'],
  ['/admin/applications', 'Applications · Admin'],
  ['/admin/interviews', 'Interviews · Admin'],
  ['/admin/reports', 'Reports · Admin'],
  ['/admin/settings', 'Settings · Admin'],
  ['/admin/notifications', 'Notifications · Admin'],
];

const titleForPath = (pathname: string): string => {
  const match = ROUTE_TITLES.find(([pattern]) => matchPath({ path: pattern, end: true }, pathname));
  return match ? `${match[1]} | ${SITE_NAME}` : DEFAULT_TITLE;
};

/** Keeps document.title in step with the current route. Renders nothing. */
const DocumentTitle = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    document.title = titleForPath(pathname);
  }, [pathname]);

  return null;
};

export default DocumentTitle;
