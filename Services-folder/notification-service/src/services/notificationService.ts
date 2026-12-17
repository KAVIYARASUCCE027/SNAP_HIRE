import { v4 as uuidv4 } from 'uuid';
import Notification, { toApiShape } from '../models/Notification.js';
import { EventEnvelope } from '../events/EventEnvelope.js';
import { sendNotificationToUser } from '../websocket/socket.js';

/**
 * Times in notification text carry their zone: the message is rendered on the server, whose zone
 * (UTC in the Docker images) is not the reader's. When the event says which zone it was scheduled
 * in (interviews carry an IANA `timezone`), the time is shown in that zone — otherwise a 10:30 IST
 * interview read as "5:00 AM UTC". Without one, the server's zone applies (set TZ to change it).
 */
const formatDateTime = (value: unknown, timeZone?: unknown): string | null => {
    if (value === undefined || value === null || value === '') return null;
    const date = new Date(value as string);
    if (Number.isNaN(date.getTime())) return null;
    // Explicit fields: dateStyle/timeStyle cannot be combined with timeZoneName (that throws).
    const options: Intl.DateTimeFormatOptions = {
        year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    };
    if (typeof timeZone === 'string' && timeZone.trim()) {
        try {
            return date.toLocaleString('en-US', { ...options, timeZone: timeZone.trim() });
        } catch {
            // Unknown zone id — fall through to the server's zone rather than drop the time.
        }
    }
    return date.toLocaleString('en-US', options);
};

/** Words that stay upper-case when an enum value is written into a sentence. */
const ACRONYMS = new Set(['HR']);

/** "SYSTEM_DESIGN" → "system design", "HR" → "HR" — an enum value as words inside a sentence. */
const enumToWords = (value: unknown): string =>
    String(value ?? '')
        .split('_')
        .filter(Boolean)
        .map((word) => (ACRONYMS.has(word.toUpperCase()) ? word.toUpperCase() : word.toLowerCase()))
        .join(' ');

/**
 * Candidate-facing title and message for each application status. These used to read
 * "Your application status is now SHORTLISTED." — the raw enum name, like an error code.
 * The job title is included whenever the event carries one.
 */
const applicationStatusNotice = (status: string, jobTitle?: string): { title: string; message: string } => {
    const forJob = jobTitle ? ` for ${jobTitle}` : '';
    switch (status) {
        case 'SUBMITTED':
            return { title: 'Application Submitted', message: `Your application${forJob} has been submitted.` };
        case 'UNDER_REVIEW':
            return { title: 'Application Under Review', message: `Your application${forJob} is now being reviewed by the hiring team.` };
        case 'SHORTLISTED':
            return { title: "You've Been Shortlisted", message: `Good news! You've been shortlisted${forJob}. The recruiter may reach out to schedule an interview.` };
        case 'HIRED':
            return { title: "You've Been Hired", message: `Congratulations! You've been selected${forJob}.` };
        case 'REJECTED':
            return { title: 'Application Update', message: `Thank you for applying${forJob}. The company has decided to move forward with other candidates.` };
        case 'WITHDRAWN':
            return { title: 'Application Withdrawn', message: `Your application${forJob} has been withdrawn.` };
        default:
            return { title: 'Application Status Changed', message: `Your application${forJob} is now ${enumToWords(status) || 'updated'}.` };
    }
};

/**
 * Recruiter-facing title and message for a new applicant on one of their jobs. application-service
 * adds the applicant's name and the job title when it can resolve them; either may be missing.
 */
const newApplicationNotice = (candidateName?: string, jobTitle?: string): { title: string; message: string } => ({
    title: 'New Application',
    message: `${candidateName || 'A candidate'} applied for ${jobTitle || 'one of your jobs'}.`,
});

/** Plain-language fallback text for proctoring alerts that arrive without their own message. */
const PROCTORING_FALLBACK_MESSAGES: Record<string, string> = {
    MULTIPLE_PERSONS: "More than one person was detected on camera during a candidate's assessment.",
    PHONE_DETECTED: "A phone was detected on camera during a candidate's assessment.",
    FACE_MISMATCH: "The face on camera didn't match the candidate's reference photo during an assessment.",
    CAMERA_UNAVAILABLE: "A candidate's camera became unavailable during an assessment.",
    ATTEMPT_TERMINATED: "A candidate's assessment attempt was terminated by proctoring.",
};

export const processApplicationEvent = async (event: EventEnvelope) => {
    const payload = event.payload;

    if (event.eventType === 'ApplicationSubmitted') {
        // Notification for Candidate
        await createAndSendNotification(
            payload.candidateId,
            'APPLICATION_SUBMITTED',
            'Application Submitted',
            payload.jobTitle
                ? `Your application for ${payload.jobTitle} has been successfully submitted.`
                : 'Your application has been successfully submitted.', // the raw job id meant nothing to a reader
            'APPLICATION',
            payload.applicationId,
            { jobId: payload.jobId }
        );
        // ...and for the recruiter who owns the job, when application-service could resolve them
        if (payload.recruiterId) {
            const notice = newApplicationNotice(payload.candidateName, payload.jobTitle);
            await createAndSendNotification(
                payload.recruiterId,
                'NEW_APPLICATION',
                notice.title,
                notice.message,
                'APPLICATION',
                payload.applicationId,
                { jobId: payload.jobId, candidateId: payload.candidateId }
            );
        }
    }
    else if (event.eventType === 'ApplicationStatusChanged') {
        const notice = applicationStatusNotice(payload.newStatus, payload.jobTitle);
        await createAndSendNotification(
            payload.candidateId,
            'APPLICATION_STATUS_CHANGED',
            notice.title,
            notice.message,
            'APPLICATION',
            payload.applicationId,
            { jobId: payload.jobId, newStatus: payload.newStatus }
        );
    }
    // ApplicationWithdrawn -> Usually notifies recruiter, but candidateId is all we have in payload reliably
};

export const processAssessmentEvent = async (event: EventEnvelope) => {
    const payload = event.payload;

    if (event.eventType === 'AssessmentAssigned') {
        const deadline = formatDateTime(payload.expiryTime);
        const title = payload.templateTitle || 'a new assessment';
        await createAndSendNotification(
            payload.candidateId,
            'ASSESSMENT_ASSIGNED',
            'New Assessment Assigned',
            deadline
                ? `You've been assigned "${title}"${payload.jobTitle ? ` for ${payload.jobTitle}` : ''}. Complete it before ${deadline}.`
                : `You've been assigned "${title}"${payload.jobTitle ? ` for ${payload.jobTitle}` : ''}.`,
            'ASSESSMENT_ASSIGNMENT',
            payload.assignmentId,
            { templateId: payload.templateId, jobId: payload.jobId, scheduledStart: payload.scheduledStart, expiryTime: payload.expiryTime }
        );
    }
};

/** Violation types serious enough to interrupt the recruiter with a notification. Everything else
 * (a glance away, a brief tab switch) still reaches the audit trail in assessment-service's Mongo
 * and the live monitor page — it just doesn't page anyone. */
const ALERT_WORTHY_PROCTORING_TYPES = new Set([
    'MULTIPLE_PERSONS', 'PHONE_DETECTED', 'FACE_MISMATCH', 'CAMERA_UNAVAILABLE', 'ATTEMPT_TERMINATED',
]);

export const processProctoringEvent = async (event: EventEnvelope) => {
    const payload = event.payload;
    const type: string | undefined = payload.type;

    if (!type || !ALERT_WORTHY_PROCTORING_TYPES.has(type)) return;
    if (!payload.assignedByRecruiterId) return; // No known assignment to attribute this to.
    // The recruiter who just ended the attempt from the monitor needs no alert about their own action;
    // automatic terminations (no actor) and ones by another recruiter or an admin still alert them.
    if (event.actorId && event.actorId === payload.assignedByRecruiterId) return;

    const title = type === 'ATTEMPT_TERMINATED' ? 'Assessment Terminated' : 'Proctoring Alert';
    const message = payload.message
        || PROCTORING_FALLBACK_MESSAGES[type]
        || `A proctoring alert (${enumToWords(type)}) was raised during a candidate's assessment.`;

    await createAndSendNotification(
        payload.assignedByRecruiterId,
        `PROCTORING_${type}`,
        title,
        message,
        'PROCTORING_EVENT',
        payload.attemptId,
        { assignmentId: payload.assignmentId, templateId: payload.templateId, candidateId: payload.candidateId, severity: payload.severity }
    );
};

export const processInterviewEvent = async (event: EventEnvelope) => {
    const payload = event.payload;

    if (event.eventType === 'InterviewScheduled') {
        await createAndSendNotification(
            payload.candidateId,
            'INTERVIEW_SCHEDULED',
            'Interview Scheduled',
            `Your ${payload.roundType ? `${enumToWords(payload.roundType)} ` : ''}interview${payload.jobTitle ? ` for ${payload.jobTitle}` : ''} is scheduled for ${formatDateTime(payload.scheduledStart, payload.timezone) ?? 'the agreed time'}.`,
            'INTERVIEW',
            payload.interviewId,
            { applicationId: payload.applicationId }
        );
    }
    else if (event.eventType === 'InterviewRescheduled') {
        await createAndSendNotification(
            payload.candidateId,
            'INTERVIEW_RESCHEDULED',
            'Interview Rescheduled',
            `Your interview${payload.jobTitle ? ` for ${payload.jobTitle}` : ''} has been rescheduled to ${formatDateTime(payload.newStart, payload.timezone) ?? 'a new time'}.`,
            'INTERVIEW',
            payload.interviewId,
            { applicationId: payload.applicationId }
        );
    }
    else if (event.eventType === 'InterviewCancelled') {
        await createAndSendNotification(
            payload.candidateId,
            'INTERVIEW_CANCELLED',
            'Interview Cancelled',
            `Your interview${payload.jobTitle ? ` for ${payload.jobTitle}` : ''} has been cancelled.`,
            'INTERVIEW',
            payload.interviewId,
            { applicationId: payload.applicationId }
        );
    }
    // Completed/FeedbackSubmitted notify recruiter, ignoring if recruiterId not present
};

const createAndSendNotification = async (
    userId: string, type: string, title: string, message: string, entityType: string, entityId: string, metadata?: any
) => {
    if (!userId) return; // Cannot notify an unknown user

    const notification = await Notification.create({
        notificationId: uuidv4(),
        userId,
        type,
        title,
        message,
        entityType,
        entityId,
        metadata
    });

    sendNotificationToUser(userId, toApiShape(notification));
};
