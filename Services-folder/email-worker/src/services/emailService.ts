import { EventEnvelope } from '../events/EventEnvelope';
import { ConsoleEmailProvider } from '../providers/ConsoleEmailProvider';

const emailProvider = new ConsoleEmailProvider();

export const processEmailEvent = async (event: EventEnvelope) => {
    const payload = event.payload;

    if (event.eventType === 'ApplicationSubmitted') {
        const html = `<p>Dear candidate, your application for job ${payload.jobId} is successfully submitted.</p>`;
        await emailProvider.sendEmail(payload.candidateId + '@example.com', 'Application Submitted', html);
    } 
    else if (event.eventType === 'ApplicationStatusChanged') {
        const html = `<p>Your application status is now ${payload.newStatus}.</p>`;
        await emailProvider.sendEmail(payload.candidateId + '@example.com', 'Application Status Changed', html);
    }
    else if (event.eventType === 'InterviewScheduled') {
        const html = `<p>Your interview is scheduled for ${payload.scheduledStart}.</p>`;
        await emailProvider.sendEmail(payload.candidateId + '@example.com', 'Interview Scheduled', html);
    }
    else if (event.eventType === 'InterviewRescheduled') {
        const html = `<p>Your interview has been rescheduled to ${payload.newStart}.</p>`;
        await emailProvider.sendEmail(payload.candidateId + '@example.com', 'Interview Rescheduled', html);
    }
    else if (event.eventType === 'InterviewCancelled') {
        const html = `<p>Your interview has been cancelled.</p>`;
        await emailProvider.sendEmail(payload.candidateId + '@example.com', 'Interview Cancelled', html);
    }
};
