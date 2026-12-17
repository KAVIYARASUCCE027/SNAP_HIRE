import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { EventEnvelope } from '../events/EventEnvelope.js';

// Stand-ins for MongoDB and Socket.IO: what gets stored, and what gets pushed to whom.
const create = jest.fn(async (doc: Record<string, unknown>) => doc);
const sendNotificationToUser = jest.fn();

jest.unstable_mockModule('../models/Notification.js', () => ({
    default: { create },
    toApiShape: (notification: unknown) => notification,
}));
jest.unstable_mockModule('../websocket/socket.js', () => ({ sendNotificationToUser }));

const { processApplicationEvent, processProctoringEvent } = await import('./notificationService.js');

const submitted = (payload: Record<string, unknown>): EventEnvelope => ({
    eventId: 'event-1',
    eventType: 'ApplicationSubmitted',
    eventVersion: 1,
    occurredAt: '2026-11-21T10:00:00Z',
    producer: 'application-service',
    correlationId: 'correlation-1',
    actorId: 'candidate-1',
    payload: { applicationId: 'app-1', jobId: 'job-1', candidateId: 'candidate-1', status: 'SUBMITTED', ...payload },
});

const stored = () => create.mock.calls.map(([doc]) => doc);

describe('an ApplicationSubmitted event', () => {
    beforeEach(() => {
        create.mockClear();
        sendNotificationToUser.mockClear();
    });

    it('also tells the recruiter who owns the job, naming the applicant', async () => {
        await processApplicationEvent(submitted({
            jobTitle: 'Senior Backend Developer', recruiterId: 'recruiter-1', candidateName: 'Ananya Sharma',
        }));

        expect(stored()).toEqual([
            expect.objectContaining({ userId: 'candidate-1', type: 'APPLICATION_SUBMITTED' }),
            expect.objectContaining({
                userId: 'recruiter-1',
                type: 'NEW_APPLICATION',
                title: 'New Application',
                message: 'Ananya Sharma applied for Senior Backend Developer.',
                entityType: 'APPLICATION',
                entityId: 'app-1',
                metadata: { jobId: 'job-1', candidateId: 'candidate-1' },
            }),
        ]);
        expect(sendNotificationToUser).toHaveBeenCalledWith(
            'recruiter-1', expect.objectContaining({ type: 'NEW_APPLICATION' }));
    });

    it('still reads naturally without the applicant name or job title', async () => {
        await processApplicationEvent(submitted({ recruiterId: 'recruiter-1' }));

        expect(stored()[1]).toEqual(expect.objectContaining({
            userId: 'recruiter-1', message: 'A candidate applied for one of your jobs.',
        }));
    });

    it('tells only the candidate when the recruiter is unknown', async () => {
        await processApplicationEvent(submitted({ jobTitle: 'Senior Backend Developer' }));

        expect(stored()).toEqual([
            expect.objectContaining({ userId: 'candidate-1', type: 'APPLICATION_SUBMITTED' }),
        ]);
        expect(sendNotificationToUser).toHaveBeenCalledTimes(1);
    });
});

const proctoring = (type: string, actorId: string | null): EventEnvelope => ({
    eventId: `proctoring-${type}`,
    eventType: `ProctoringEvent.${type}`,
    eventVersion: 1,
    occurredAt: '2026-11-22T14:00:00Z',
    producer: 'assessment-service',
    correlationId: 'attempt-1',
    actorId: actorId as string,
    payload: {
        attemptId: 'attempt-1', assignmentId: 'assignment-1', templateId: 'template-1', candidateId: 'candidate-1',
        assignedByRecruiterId: 'recruiter-1', type, severity: 'HIGH', source: actorId ? 'RECRUITER' : 'SYSTEM',
        message: type === 'ATTEMPT_TERMINATED' ? 'Terminated by recruiter: second person in the room' : 'Camera was turned off or disconnected',
    },
});

describe('a proctoring event', () => {
    beforeEach(() => {
        create.mockClear();
        sendNotificationToUser.mockClear();
    });

    it('alerts the recruiter who assigned the assessment, with what the monitor link needs', async () => {
        await processProctoringEvent(proctoring('CAMERA_UNAVAILABLE', null));

        expect(stored()).toEqual([expect.objectContaining({
            userId: 'recruiter-1', type: 'PROCTORING_CAMERA_UNAVAILABLE', title: 'Proctoring Alert',
            entityType: 'PROCTORING_EVENT', entityId: 'attempt-1',
            metadata: expect.objectContaining({ templateId: 'template-1' }),
        })]);
    });

    it('does not alert recruiters about an attempt they ended themselves', async () => {
        await processProctoringEvent(proctoring('ATTEMPT_TERMINATED', 'recruiter-1'));

        expect(create).not.toHaveBeenCalled();
    });

    it('still alerts them when it ended automatically or someone else ended it', async () => {
        await processProctoringEvent(proctoring('ATTEMPT_TERMINATED', null));
        await processProctoringEvent(proctoring('ATTEMPT_TERMINATED', 'admin-1'));

        expect(stored()).toHaveLength(2);
        expect(stored()[0]).toEqual(expect.objectContaining({ userId: 'recruiter-1', title: 'Assessment Terminated' }));
    });
});
