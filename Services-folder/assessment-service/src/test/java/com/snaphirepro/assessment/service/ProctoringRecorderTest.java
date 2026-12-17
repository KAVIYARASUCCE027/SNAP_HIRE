package com.snaphirepro.assessment.service;

import com.snaphirepro.assessment.entity.AssessmentAttempt;
import com.snaphirepro.assessment.entity.ProctoringEvent;
import com.snaphirepro.assessment.entity.ProctoringEventSource;
import com.snaphirepro.assessment.entity.ProctoringEventType;
import com.snaphirepro.assessment.entity.ProctoringSeverity;
import com.snaphirepro.assessment.messaging.ProctoringEventPublisher;
import com.snaphirepro.assessment.repository.ProctoringEventRepository;
import com.snaphirepro.assessment.repository.ProctoringEvidenceRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.mongodb.core.MongoTemplate;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;

/** Who the recruiter's timeline says an event came from. */
@ExtendWith(MockitoExtension.class)
class ProctoringRecorderTest {

    @Mock
    private MongoTemplate mongoTemplate;
    @Mock
    private ProctoringEventRepository eventRepository;
    @Mock
    private ProctoringEvidenceRepository evidenceRepository;
    @Mock
    private ProctoringEventPublisher eventPublisher;

    private ProctoringRecorder recorder;
    private final AssessmentAttempt attempt = AssessmentAttempt.builder()
            .attemptId("att-1").assignmentId("asg-1").templateId("tpl-1").candidateId("cand-1").build();

    @BeforeEach
    void setUp() {
        recorder = new ProctoringRecorder(mongoTemplate, eventRepository, evidenceRepository, eventPublisher);
    }

    private ProctoringEvent saved() {
        ArgumentCaptor<ProctoringEvent> event = ArgumentCaptor.forClass(ProctoringEvent.class);
        verify(eventRepository).save(event.capture());
        return event.getValue();
    }

    @Test
    void aRecruiterEndingTheAttemptIsShownAsTheRecruiter() {
        recorder.recordEvent(attempt, ProctoringEventType.ATTEMPT_TERMINATED, ProctoringSeverity.HIGH,
                "Terminated by recruiter: second person in the room", null, "recruiter-1");

        ProctoringEvent event = saved();
        assertEquals(ProctoringEventSource.RECRUITER, event.getSource());
        assertEquals("recruiter-1", event.getActorId());
    }

    @Test
    void automaticTerminationStaysTheSystems() {
        recorder.recordEvent(attempt, ProctoringEventType.ATTEMPT_TERMINATED, ProctoringSeverity.HIGH,
                "Automatically terminated: the person in front of the camera did not match", null, null);

        assertEquals(ProctoringEventSource.SYSTEM, saved().getSource());
    }

    @Test
    void browserAndAiEventsKeepTheirOwnSource() {
        recorder.recordEvent(attempt, ProctoringEventType.TAB_SWITCH, ProctoringSeverity.MEDIUM,
                "Switched to another tab or minimized the exam", null, null);

        assertEquals(ProctoringEventSource.BROWSER, saved().getSource());
    }
}
