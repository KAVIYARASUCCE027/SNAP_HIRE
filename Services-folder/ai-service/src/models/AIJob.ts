import mongoose, { Document, Schema } from 'mongoose';

export enum AIJobType {
    RESUME_ANALYSIS = 'RESUME_ANALYSIS',
    SKILL_EXTRACTION = 'SKILL_EXTRACTION',
    JOB_MATCH = 'JOB_MATCH',
    CANDIDATE_JOB_MATCH = 'CANDIDATE_JOB_MATCH',
    CANDIDATE_INSIGHTS = 'CANDIDATE_INSIGHTS'
}

export enum AIJobStatus {
    PENDING = 'PENDING',
    PROCESSING = 'PROCESSING',
    COMPLETED = 'COMPLETED',
    FAILED = 'FAILED'
}

export interface IAIJob extends Document {
    aiJobId: string;
    type: AIJobType;
    requesterId: string;
    targetId?: string;
    status: AIJobStatus;
    provider: string;
    aiModel?: string;
    promptVersion?: string;
    requestHash?: string;
    result?: Record<string, any>;
    errorCode?: string;
    errorMessage?: string;
    retryCount: number;
    startedAt?: Date;
    completedAt?: Date;
    createdAt: Date;
    updatedAt: Date;
}

const AIJobSchema: Schema = new Schema({
    aiJobId: { type: String, required: true, unique: true },
    type: { type: String, enum: Object.values(AIJobType), required: true },
    requesterId: { type: String, required: true },
    targetId: { type: String },
    status: { type: String, enum: Object.values(AIJobStatus), default: AIJobStatus.PENDING },
    provider: { type: String, required: true },
    aiModel: { type: String },
    promptVersion: { type: String },
    requestHash: { type: String },
    result: { type: Schema.Types.Mixed },
    errorCode: { type: String },
    errorMessage: { type: String },
    retryCount: { type: Number, default: 0 },
    startedAt: { type: Date },
    completedAt: { type: Date }
}, {
    timestamps: true // Adds createdAt and updatedAt
});

// Create index for fast lookups by ID and Hash for idempotency
AIJobSchema.index({ aiJobId: 1 });
AIJobSchema.index({ requestHash: 1 });

export default mongoose.model<IAIJob>('AIJob', AIJobSchema);
