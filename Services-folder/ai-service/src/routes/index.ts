import { Router } from 'express';
import { authenticateJwt, requireRole } from '../middleware/authMiddleware.js';
import { 
    analyzeResume, 
    extractSkills, 
    matchJob, 
    candidateJobMatch, 
    generateInsights, 
    getJobStatus 
} from '../controllers/aiController.js';

const router = Router();

// Protect all AI routes
router.use(authenticateJwt);

// Candidate routes
router.post('/resume/analyze', requireRole(['CANDIDATE', 'RECRUITER', 'ADMIN']), analyzeResume);
router.post('/resume/extract-skills', requireRole(['CANDIDATE', 'RECRUITER', 'ADMIN']), extractSkills);
router.post('/candidates/me/job-match/:jobId', requireRole(['CANDIDATE']), candidateJobMatch);
router.post('/candidates/me/insights', requireRole(['CANDIDATE']), generateInsights);

// Recruiter routes
router.post('/jobs/:jobId/match', requireRole(['RECRUITER', 'ADMIN']), matchJob);

// Common route to fetch job status
router.get('/jobs/:aiJobId', getJobStatus);

export default router;
