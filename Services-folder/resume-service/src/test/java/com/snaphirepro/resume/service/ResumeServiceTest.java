package com.snaphirepro.resume.service;

import com.snaphirepro.resume.client.AtsServiceClient;
import com.snaphirepro.resume.exception.ResumeOwnershipException;
import com.snaphirepro.resume.exception.UnsupportedResumeTypeException;
import com.snaphirepro.resume.model.ParsedResumeData;
import com.snaphirepro.resume.model.ParsingStatus;
import com.snaphirepro.resume.model.Resume;
import com.snaphirepro.resume.outbox.OutboxEventFactory;
import com.snaphirepro.resume.repository.ResumeRepository;
import com.snaphirepro.resume.service.parser.ResumeParser;
import com.snaphirepro.resume.service.storage.ResumeStorageProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.Resource;
import org.springframework.mock.web.MockMultipartFile;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
public class ResumeServiceTest {

    @Mock
    private ResumeRepository resumeRepository;

    @Mock
    private ResumeStorageProvider storageProvider;

    @Mock
    private ResumeParser resumeParser;

    @Mock
    private AtsServiceClient atsServiceClient;

    @Mock
    private OutboxEventFactory outboxEventFactory;

    @InjectMocks
    private ResumeService resumeService;

    private Resume testResume;
    private final String CANDIDATE_ID = "cand-123";
    private final String RESUME_ID = "res-456";

    @BeforeEach
    void setUp() {
        testResume = Resume.builder()
                .resumeId(RESUME_ID)
                .candidateId(CANDIDATE_ID)
                .version(1)
                .active(true)
                .parsingStatus(ParsingStatus.COMPLETED)
                .extractedText("Parsed Content")
                .build();
    }

    @Test
    void testUploadResume_Success() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "test.pdf", "application/pdf", "dummy content".getBytes());

        when(storageProvider.upload(any(), eq(CANDIDATE_ID), any())).thenReturn("LOCAL_PATH");
        when(resumeRepository.findTopByCandidateIdOrderByVersionDesc(CANDIDATE_ID)).thenReturn(Optional.empty());
        when(resumeRepository.findByCandidateIdAndActiveTrue(CANDIDATE_ID)).thenReturn(Optional.empty());
        when(resumeRepository.save(any(Resume.class))).thenAnswer(i -> i.getArguments()[0]);

        Resume result = resumeService.uploadResume(file, CANDIDATE_ID, "My Resume");

        // Parsing now runs off-thread (see parseAsync) — uploadResume itself must return
        // immediately with the record still PROCESSING, not wait for text extraction to finish.
        assertNotNull(result);
        assertEquals(CANDIDATE_ID, result.getCandidateId());
        assertEquals(1, result.getVersion());
        assertTrue(result.isActive());
        assertEquals(ParsingStatus.PROCESSING, result.getParsingStatus());
    }

    @Test
    void testUploadResume_UnsupportedType() {
        MockMultipartFile file = new MockMultipartFile(
                "file", "test.txt", "text/plain", "dummy content".getBytes());

        assertThrows(UnsupportedResumeTypeException.class, () -> {
            resumeService.uploadResume(file, CANDIDATE_ID, "My Resume");
        });
    }

    @Test
    void testGetResumeMetadata_Success() {
        when(resumeRepository.findByResumeId(RESUME_ID)).thenReturn(Optional.of(testResume));

        Resume result = resumeService.getResumeMetadata(RESUME_ID, CANDIDATE_ID, false);

        assertEquals(RESUME_ID, result.getResumeId());
    }

    @Test
    void testGetResumeMetadata_OwnershipFailure() {
        when(resumeRepository.findByResumeId(RESUME_ID)).thenReturn(Optional.of(testResume));

        assertThrows(ResumeOwnershipException.class, () -> {
            resumeService.getResumeMetadata(RESUME_ID, "wrong-cand", false);
        });
    }

    @Test
    void testActivateResume() {
        Resume newResume = Resume.builder().resumeId("new-res").candidateId(CANDIDATE_ID).active(false).build();

        when(resumeRepository.findByResumeId("new-res")).thenReturn(Optional.of(newResume));
        when(resumeRepository.findByCandidateIdAndActiveTrue(CANDIDATE_ID)).thenReturn(Optional.of(testResume));
        when(resumeRepository.save(any(Resume.class))).thenAnswer(i -> i.getArguments()[0]);

        Resume result = resumeService.activateResume("new-res", CANDIDATE_ID);

        assertTrue(result.isActive());
        assertFalse(testResume.isActive());
        verify(resumeRepository, times(2)).save(any(Resume.class)); // 1 to deactivate, 1 to activate
    }

    @Test
    void testParseAsync_Success() throws IOException {
        Resume processingResume = Resume.builder()
                .resumeId(RESUME_ID)
                .candidateId(CANDIDATE_ID)
                .originalFileName("test.pdf")
                .storageKey("LOCAL_PATH")
                .parsingStatus(ParsingStatus.PROCESSING)
                .build();

        Resource mockResource = mock(Resource.class);
        when(mockResource.getInputStream()).thenReturn(new ByteArrayInputStream("dummy bytes".getBytes()));

        ParsedResumeData parsedData = ParsedResumeData.builder().fullName("Arun Kumar").build();

        when(resumeRepository.findByResumeId(RESUME_ID)).thenReturn(Optional.of(processingResume));
        when(storageProvider.download("LOCAL_PATH")).thenReturn(mockResource);
        when(resumeParser.extractText(any(), eq("test.pdf"))).thenReturn("extracted text");
        when(atsServiceClient.parseResume(eq(RESUME_ID), eq(CANDIDATE_ID), anyString())).thenReturn(parsedData);
        when(resumeRepository.save(any(Resume.class))).thenAnswer(i -> i.getArguments()[0]);

        // @Async is a Spring-proxy concern — calling the method directly on the plain (unproxied)
        // object under test runs it synchronously on this thread, which is exactly what a
        // deterministic unit test wants.
        resumeService.parseAsync(RESUME_ID);

        assertEquals(ParsingStatus.COMPLETED, processingResume.getParsingStatus());
        assertEquals("extracted text", processingResume.getExtractedText());
        assertEquals("Arun Kumar", processingResume.getParsedData().getFullName());
        verify(outboxEventFactory).saveResumeParsedEvent(eq(processingResume), anyString(), eq(CANDIDATE_ID));
    }

    @Test
    void testParseAsync_MarksFailedOnExtractionError() throws IOException {
        Resume processingResume = Resume.builder()
                .resumeId(RESUME_ID)
                .candidateId(CANDIDATE_ID)
                .originalFileName("test.pdf")
                .storageKey("LOCAL_PATH")
                .parsingStatus(ParsingStatus.PROCESSING)
                .build();

        when(resumeRepository.findByResumeId(RESUME_ID)).thenReturn(Optional.of(processingResume));
        when(storageProvider.download("LOCAL_PATH")).thenThrow(new RuntimeException("storage unavailable"));
        when(resumeRepository.save(any(Resume.class))).thenAnswer(i -> i.getArguments()[0]);

        resumeService.parseAsync(RESUME_ID);

        assertEquals(ParsingStatus.FAILED, processingResume.getParsingStatus());
        // A failed parse is still reported — ats-service's consumer needs the event either way
        // to mark the application's ATS status FAILED rather than leaving it stuck PENDING forever.
        verify(outboxEventFactory).saveResumeParsedEvent(eq(processingResume), anyString(), eq(CANDIDATE_ID));
    }
}
