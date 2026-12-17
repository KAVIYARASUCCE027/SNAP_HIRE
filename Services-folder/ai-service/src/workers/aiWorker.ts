import { getChannel } from '../config/rabbitmq.js';
import AIJob, { AIJobStatus, AIJobType } from '../models/AIJob.js';
import { getAIProvider } from '../providers/AIProviderFactory.js';
import { publishEvent } from '../events/publisher.js';
import { cacheResult } from '../utils/redisUtils.js';

export const startWorkers = async () => {
    const channel = getChannel();
    const queue = 'snaphire.ai.jobs';

    channel.consume(queue, async (msg: any) => {
        if (!msg) return;

        let eventPayload;
        try {
            eventPayload = JSON.parse(msg.content.toString());
        } catch (err) {
            console.error('Invalid message format', err);
            channel.ack(msg);
            return;
        }

        const { aiJobId, type, payload } = eventPayload;
        console.log(`Processing AI Job ${aiJobId} of type ${type}`);

        try {
            const job = await AIJob.findOne({ aiJobId });
            if (!job || job.status !== AIJobStatus.PENDING) {
                console.log(`Job ${aiJobId} not found or not in PENDING state. Skipping.`);
                channel.ack(msg);
                return;
            }

            job.status = AIJobStatus.PROCESSING;
            job.startedAt = new Date();
            await job.save();

            const provider = getAIProvider();
            let result;

            switch (type as AIJobType) {
                case AIJobType.RESUME_ANALYSIS:
                    result = await provider.analyzeResume(payload.resumeText);
                    break;
                case AIJobType.SKILL_EXTRACTION:
                    result = await provider.extractSkills(payload.resumeText);
                    break;
                case AIJobType.JOB_MATCH:
                case AIJobType.CANDIDATE_JOB_MATCH:
                    result = await provider.matchJob(payload.resumeText, payload.jobDescription);
                    break;
                case AIJobType.CANDIDATE_INSIGHTS:
                    result = await provider.generateInsights(payload.resumeText, payload.targetRoles);
                    break;
                default:
                    throw new Error(`Unsupported AI Job Type: ${type}`);
            }

            // Save result
            job.status = AIJobStatus.COMPLETED;
            job.result = result;
            job.completedAt = new Date();
            await job.save();

            // Cache result if requestHash exists
            if (job.requestHash) {
                await cacheResult(job.requestHash, result);
            }

            // Publish completed event
            await publishEvent(`ai.${type.toLowerCase().replace(/_/g, '.')}.completed`, {
                aiJobId: job.aiJobId,
                targetId: job.targetId,
                result: job.result
            });

            channel.ack(msg);

        } catch (error: any) {
            console.error(`Error processing job ${aiJobId}:`, error);

            const job = await AIJob.findOne({ aiJobId });
            if (job) {
                job.retryCount += 1;
                
                const maxRetries = parseInt(process.env.AI_MAX_RETRIES || '3', 10);
                // Simple retry logic: if it's not a permanent error, and we haven't exceeded retries
                if (job.retryCount <= maxRetries && !isPermanentError(error)) {
                    job.status = AIJobStatus.PENDING;
                    job.errorCode = 'AI_PROVIDER_UNAVAILABLE';
                    job.errorMessage = error.message;
                    await job.save();
                    // Nack with requeue=true
                    channel.nack(msg, false, true);
                    return;
                }

                job.status = AIJobStatus.FAILED;
                job.errorCode = 'AI_PROCESSING_FAILED';
                job.errorMessage = error.message;
                job.completedAt = new Date();
                await job.save();

                // Publish failed event
                await publishEvent(`ai.${job.type.toLowerCase().replace(/_/g, '.')}.failed`, {
                    aiJobId: job.aiJobId,
                    errorCode: job.errorCode,
                    errorMessage: job.errorMessage
                });
            }

            // Acknowledge the message so it's removed from queue (we saved the failure in DB)
            channel.ack(msg);
        }
    });
};

function isPermanentError(error: any): boolean {
    // Determine if the error is permanent based on the provider's error format
    // E.g., 400 Bad Request from OpenAI is permanent, 429 or 5xx is transient.
    if (error && error.status) {
        if (error.status >= 400 && error.status < 500 && error.status !== 429) {
            return true;
        }
    }
    return false;
}
