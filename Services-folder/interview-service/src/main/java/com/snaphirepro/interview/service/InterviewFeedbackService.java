package com.snaphirepro.interview.service;

import com.snaphirepro.interview.client.ApplicationServiceClient;
import com.snaphirepro.interview.dto.FeedbackRequest;
import com.snaphirepro.interview.dto.InterviewResponse;
import com.snaphirepro.interview.entity.Interview;
import com.snaphirepro.interview.entity.InterviewFeedback;
import com.snaphirepro.interview.entity.ParticipantRole;
import com.snaphirepro.interview.outbox.OutboxEventFactory;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.slf4j.MDC;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class InterviewFeedbackService {

    private final InterviewService interviewService;
    private final ApplicationServiceClient applicationServiceClient;
    private final InterviewMapper interviewMapper;
    private final OutboxEventFactory outboxEventFactory;

    @Transactional
    public InterviewResponse submitFeedback(String interviewId, FeedbackRequest request, String reviewerId, boolean isAdmin) {
        Interview interview = interviewService.getInterviewEntity(interviewId);
        
        validateReviewerAuthorization(interview, reviewerId, isAdmin);
        
        // Prevent duplicate feedback
        boolean alreadySubmitted = interview.getFeedback().stream()
                .anyMatch(f -> f.getReviewerId().equals(reviewerId));
                
        if (alreadySubmitted) {
            throw new org.springframework.dao.DuplicateKeyException("reviewerId duplicate"); // Caught by exception handler
        }
        
        InterviewFeedback feedback = InterviewFeedback.builder()
                .feedbackId(UUID.randomUUID().toString())
                .reviewerId(reviewerId)
                .rating(request.getRating())
                .strengths(request.getStrengths())
                .weaknesses(request.getWeaknesses())
                .comments(request.getComments())
                .recommendation(request.getRecommendation())
                .createdAt(Instant.now())
                .updatedAt(Instant.now())
                .build();
                
        interview.getFeedback().add(feedback);
        interview.setUpdatedAt(Instant.now());
        
        interviewService.saveInterview(interview);

        String correlationId = MDC.get("X-Correlation-ID") != null ? MDC.get("X-Correlation-ID") : UUID.randomUUID().toString();
        outboxEventFactory.saveInterviewFeedbackSubmittedEvent(interview.getInterviewId(), interview.getApplicationId(), interview.getJobId(), reviewerId, correlationId, reviewerId);
        
        return interviewMapper.toResponse(interview, true);
    }
    
    @Transactional
    public InterviewResponse updateFeedback(String interviewId, String feedbackId, FeedbackRequest request, String reviewerId, boolean isAdmin) {
        Interview interview = interviewService.getInterviewEntity(interviewId);
        
        Optional<InterviewFeedback> feedbackOpt = interview.getFeedback().stream()
                .filter(f -> f.getFeedbackId().equals(feedbackId))
                .findFirst();
                
        if (feedbackOpt.isEmpty()) {
            throw new IllegalArgumentException("Feedback not found");
        }
        
        InterviewFeedback feedback = feedbackOpt.get();
        
        if (!isAdmin && !feedback.getReviewerId().equals(reviewerId)) {
            throw new AccessDeniedException("You can only modify your own feedback");
        }
        
        feedback.setRating(request.getRating());
        feedback.setStrengths(request.getStrengths());
        feedback.setWeaknesses(request.getWeaknesses());
        feedback.setComments(request.getComments());
        feedback.setRecommendation(request.getRecommendation());
        feedback.setUpdatedAt(Instant.now());
        
        interview.setUpdatedAt(Instant.now());
        interviewService.saveInterview(interview);
        
        return interviewMapper.toResponse(interview, true);
    }
    
    private void validateReviewerAuthorization(Interview interview, String reviewerId, boolean isAdmin) {
        if (isAdmin) return;
        
        boolean isParticipant = interview.getParticipants().stream()
                .anyMatch(p -> p.getUserId().equals(reviewerId) && (p.getRole() == ParticipantRole.INTERVIEWER || p.getRole() == ParticipantRole.RECRUITER));
                
        if (!isParticipant) {
            // Check if they are the recruiter who owns the job
            try {
                applicationServiceClient.getApplication(interview.getApplicationId());
            } catch (Exception e) {
                throw new AccessDeniedException("You are not authorized to submit feedback for this interview");
            }
        }
    }
}
