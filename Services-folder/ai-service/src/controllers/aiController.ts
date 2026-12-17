import { Response, NextFunction } from 'express';
import { AIService } from '../services/aiService.js';
import { AIJobType } from '../models/AIJob.js';
import { getResumeData, getCandidateResume } from '../clients/resumeClient.js';
import { getJobData } from '../clients/jobClient.js';
import { AuthRequest } from '../middleware/authMiddleware.js';

export const analyzeResume = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { resumeId } = req.body;
        if (!resumeId) {
            throw { status: 400, code: 'AI_INPUT_INVALID', message: 'resumeId is required' };
        }

        const token = req.headers.authorization as string;
        const correlationId = req.headers['x-correlation-id'] as string;
        
        // Fetch resume - downstream service enforces access control
        const resumeText = await getResumeData(resumeId, token, correlationId);
        
        const result = await AIService.createJob(
            AIJobType.RESUME_ANALYSIS,
            req.user!.id,
            resumeId,
            { resumeText }
        );

        res.status(202).json({
            aiJobId: result.aiJobId,
            status: result.status,
            isDuplicate: result.isDuplicate
        });
    } catch (err) {
        next(err);
    }
};

export const extractSkills = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { resumeId } = req.body;
        if (!resumeId) {
            throw { status: 400, code: 'AI_INPUT_INVALID', message: 'resumeId is required' };
        }

        const token = req.headers.authorization as string;
        const correlationId = req.headers['x-correlation-id'] as string;
        
        const resumeText = await getResumeData(resumeId, token, correlationId);
        
        const result = await AIService.createJob(
            AIJobType.SKILL_EXTRACTION,
            req.user!.id,
            resumeId,
            { resumeText }
        );

        res.status(202).json({
            aiJobId: result.aiJobId,
            status: result.status,
            isDuplicate: result.isDuplicate
        });
    } catch (err) {
        next(err);
    }
};

export const matchJob = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { jobId } = req.params;
        const { candidateId } = req.body; // Recruiter requested match

        if (!candidateId) {
            throw { status: 400, code: 'AI_INPUT_INVALID', message: 'candidateId is required' };
        }

        const token = req.headers.authorization as string;
        const correlationId = req.headers['x-correlation-id'] as string;

        const jobDescription = await getJobData(jobId, token, correlationId);
        const resumeText = await getCandidateResume(candidateId, token, correlationId);

        const result = await AIService.createJob(
            AIJobType.JOB_MATCH,
            req.user!.id,
            jobId,
            { jobDescription, resumeText, candidateId }
        );

        res.status(202).json({
            aiJobId: result.aiJobId,
            status: result.status,
            isDuplicate: result.isDuplicate
        });
    } catch (err) {
        next(err);
    }
};

export const candidateJobMatch = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { jobId } = req.params;
        const candidateId = req.user!.id; // Trust JWT

        const token = req.headers.authorization as string;
        const correlationId = req.headers['x-correlation-id'] as string;

        const jobDescription = await getJobData(jobId, token, correlationId);
        const resumeText = await getCandidateResume(candidateId, token, correlationId);

        const result = await AIService.createJob(
            AIJobType.CANDIDATE_JOB_MATCH,
            req.user!.id,
            jobId,
            { jobDescription, resumeText, candidateId }
        );

        res.status(202).json({
            aiJobId: result.aiJobId,
            status: result.status,
            isDuplicate: result.isDuplicate
        });
    } catch (err) {
        next(err);
    }
};

export const generateInsights = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const candidateId = req.user!.id;
        const { targetRoles } = req.body;

        const token = req.headers.authorization as string;
        const correlationId = req.headers['x-correlation-id'] as string;

        const resumeText = await getCandidateResume(candidateId, token, correlationId);

        const result = await AIService.createJob(
            AIJobType.CANDIDATE_INSIGHTS,
            req.user!.id,
            candidateId,
            { resumeText, targetRoles }
        );

        res.status(202).json({
            aiJobId: result.aiJobId,
            status: result.status,
            isDuplicate: result.isDuplicate
        });
    } catch (err) {
        next(err);
    }
};

export const getJobStatus = async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
        const { aiJobId } = req.params;
        const job = await AIService.getJob(aiJobId);

        // Only the requester (or an admin) may read a job: results hold another person's resume
        // analysis. Answer 404 rather than 403 so job ids cannot be probed for existence.
        const isOwner = job?.requesterId === req.user?.id;
        if (!job || (!isOwner && req.user?.role !== 'ADMIN')) {
            throw { status: 404, code: 'AI_JOB_NOT_FOUND', message: 'AI Job not found' };
        }

        // Standardize response
        res.json({
            aiJobId: job.aiJobId,
            type: job.type,
            status: job.status,
            result: job.status === 'COMPLETED' ? job.result : undefined,
            createdAt: job.createdAt,
            completedAt: job.completedAt
        });
    } catch (err) {
        next(err);
    }
};
