import AIJob, { IAIJob, AIJobStatus, AIJobType } from '../models/AIJob.js';
import { v4 as uuidv4 } from 'uuid';
import { generateRequestHash, acquireLock, releaseLock, getCachedResult } from '../utils/redisUtils.js';
import { publishEvent } from '../events/publisher.js';
import { PROMPT_VERSION } from '../prompts/index.js';

export class AIService {
    
    /**
     * Creates an AI Job or returns an existing one if a duplicate request is detected.
     */
    static async createJob(
        type: AIJobType, 
        requesterId: string, 
        targetId: string | undefined, 
        requestPayload: any
    ): Promise<{ aiJobId: string; status: string; isDuplicate: boolean }> {
        // Type and requester are part of the key: RESUME_ANALYSIS and SKILL_EXTRACTION send the
        // identical { resumeText } payload (and JOB_MATCH / CANDIDATE_JOB_MATCH share a shape), so
        // hashing the payload alone handed back a different job type's result. Scoping to the
        // requester also keeps one user's job from being returned to another user, which the
        // ownership check in getJobStatus relies on.
        const requestHash = generateRequestHash({ type, requesterId, payload: requestPayload });
        
        // 1. Check if we already have a successful completed job in DB for this hash
        const existingCompletedJob = await AIJob.findOne({ requestHash, status: AIJobStatus.COMPLETED });
        if (existingCompletedJob) {
            return { aiJobId: existingCompletedJob.aiJobId, status: existingCompletedJob.status, isDuplicate: true };
        }

        // 2. Check if a job is currently pending/processing for this hash
        const existingActiveJob = await AIJob.findOne({ 
            requestHash, 
            status: { $in: [AIJobStatus.PENDING, AIJobStatus.PROCESSING] } 
        });
        if (existingActiveJob) {
            return { aiJobId: existingActiveJob.aiJobId, status: existingActiveJob.status, isDuplicate: true };
        }

        // 3. Prevent race conditions with Redis Lock
        const lockAcquired = await acquireLock(requestHash, 5000);
        if (!lockAcquired) {
            // Another request just acquired the lock to create this job, wait a bit and find it
            await new Promise(resolve => setTimeout(resolve, 500));
            const activeJob = await AIJob.findOne({ requestHash });
            if (activeJob) {
                return { aiJobId: activeJob.aiJobId, status: activeJob.status, isDuplicate: true };
            }
        }

        try {
            const aiJobId = uuidv4();
            const job = new AIJob({
                aiJobId,
                type,
                requesterId,
                targetId,
                status: AIJobStatus.PENDING,
                provider: process.env.AI_PROVIDER || 'mock',
                promptVersion: PROMPT_VERSION,
                requestHash
            });

            await job.save();

            // Publish event for workers to pick up
            await publishEvent(`ai.${type.toLowerCase().replace(/_/g, '.')}.requested`, {
                aiJobId: job.aiJobId,
                type: job.type,
                requesterId: job.requesterId,
                targetId: job.targetId,
                payload: requestPayload
            });

            return { aiJobId: job.aiJobId, status: job.status, isDuplicate: false };
        } finally {
            if (lockAcquired) {
                await releaseLock(requestHash);
            }
        }
    }

    static async getJob(aiJobId: string): Promise<IAIJob | null> {
        return AIJob.findOne({ aiJobId }, '-_id -__v');
    }
}
