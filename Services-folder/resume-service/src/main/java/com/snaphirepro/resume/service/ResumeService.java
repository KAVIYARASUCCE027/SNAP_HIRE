package com.snaphirepro.resume.service;

import com.snaphirepro.resume.client.AtsServiceClient;
import com.snaphirepro.resume.exception.ResumeNotFoundException;
import com.snaphirepro.resume.exception.ResumeOwnershipException;
import com.snaphirepro.resume.exception.ResumeStorageException;
import com.snaphirepro.resume.exception.UnsupportedResumeTypeException;
import com.snaphirepro.resume.model.ParsingStatus;
import com.snaphirepro.resume.model.Resume;
import com.snaphirepro.resume.outbox.OutboxEventFactory;
import com.snaphirepro.resume.repository.ResumeRepository;
import com.snaphirepro.resume.service.parser.ResumeParser;
import com.snaphirepro.resume.service.storage.ResumeStorageProvider;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class ResumeService {

    private final ResumeRepository resumeRepository;
    private final ResumeStorageProvider storageProvider;
    private final ResumeParser resumeParser;
    private final AtsServiceClient atsServiceClient;
    private final OutboxEventFactory outboxEventFactory;

    @Value("${resume.storage.type:LOCAL}")
    private String activeStorageType;

    private static final List<String> SUPPORTED_TYPES = List.of(
            "application/pdf",
            "application/msword",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
    private static final Duration PRESIGNED_DOWNLOAD_TTL = Duration.ofMinutes(10);

    @Transactional
    public Resume uploadResume(MultipartFile file, String candidateId, String title) {
        if (file.getContentType() == null || !SUPPORTED_TYPES.contains(file.getContentType())) {
            throw new UnsupportedResumeTypeException("Unsupported file type: " + file.getContentType());
        }

        String resumeId = UUID.randomUUID().toString();
        String storageKey = storageProvider.upload(file, candidateId, resumeId);

        Resume resume = createResumeRecord(candidateId, resumeId, file.getOriginalFilename(),
                file.getContentType(), file.getSize(), storageKey, title);
        resume = resumeRepository.save(resume);

        parseAsync(resume.getResumeId());
        return resume;
    }

    /**
     * Step 1 of the direct-to-S3 upload flow: issues a presigned PUT URL the candidate's browser
     * uploads bytes to directly, without proxying through this JVM. Only meaningful when
     * resume.storage.type=S3 — {@link com.snaphirepro.resume.service.storage.LocalFileStorageProvider}
     * throws for local dev, where the existing multipart {@link #uploadResume} stays the way to upload.
     */
    public ResumeStorageProvider.PresignedUpload initiateUpload(String candidateId, String filename, String contentType) {
        if (contentType == null || !SUPPORTED_TYPES.contains(contentType)) {
            throw new UnsupportedResumeTypeException("Unsupported file type: " + contentType);
        }
        String resumeId = UUID.randomUUID().toString();
        return storageProvider.generateUploadUrl(candidateId, resumeId, filename, contentType);
    }

    /**
     * Step 2: candidate confirms the direct-to-S3 upload completed. Never trusts that claim
     * blindly — verifies the object actually exists in storage before creating the DB record.
     */
    @Transactional
    public Resume confirmUpload(String candidateId, String storageKey, String originalFilename,
                                 String contentType, Long fileSize, String title) {
        if (!storageProvider.exists(storageKey)) {
            throw new ResumeStorageException("No upload found at this location — the direct upload may not have completed.");
        }

        // storageKey shape is resumes/{candidateId}/{resumeId}/{resumeId}{ext} (see
        // S3FileStorageProvider.buildStorageKey) — resumeId is the parent directory's leaf name.
        String[] parts = storageKey.split("/");
        String resumeId = parts.length >= 3 ? parts[2] : UUID.randomUUID().toString();

        Resume resume = createResumeRecord(candidateId, resumeId, originalFilename, contentType, fileSize, storageKey, title);
        resume = resumeRepository.save(resume);

        parseAsync(resume.getResumeId());
        return resume;
    }

    public List<Resume> getCandidateResumes(String candidateId) {
        return resumeRepository.findByCandidateIdOrderByVersionDesc(candidateId);
    }

    public Resume getResumeMetadata(String resumeId, String candidateId, boolean isAdminOrRecruiter) {
        Resume resume = resumeRepository.findByResumeId(resumeId)
                .orElseThrow(() -> new ResumeNotFoundException("Resume not found with ID: " + resumeId));

        if (!isAdminOrRecruiter && !resume.getCandidateId().equals(candidateId)) {
            throw new ResumeOwnershipException("You do not have permission to access this resume");
        }
        return resume;
    }

    public Resume getActiveResumeForCandidate(String requestedCandidateId, String currentUserId, boolean isAdminOrRecruiter) {
        if (!isAdminOrRecruiter && !requestedCandidateId.equals(currentUserId)) {
            throw new ResumeOwnershipException("You do not have permission to access this candidate's active resume");
        }

        return resumeRepository.findByCandidateIdAndActiveTrue(requestedCandidateId)
                .orElseThrow(() -> new ResumeNotFoundException("No active resume found for candidate: " + requestedCandidateId));
    }

    public Resource downloadResume(String resumeId, String candidateId, boolean isAdminOrRecruiter) {
        Resume resume = getResumeMetadata(resumeId, candidateId, isAdminOrRecruiter);
        return storageProvider.download(resume.getStorageKey());
    }

    /**
     * A short-lived URL the caller's browser opens directly — no bytes proxied through this JVM,
     * no permanent public link. Only available in S3 mode; local dev keeps using {@link #downloadResume}.
     */
    public String getPresignedViewUrl(String resumeId, String candidateId, boolean isAdminOrRecruiter) {
        Resume resume = getResumeMetadata(resumeId, candidateId, isAdminOrRecruiter);
        return storageProvider.generatePresignedDownloadUrl(resume.getStorageKey(), PRESIGNED_DOWNLOAD_TTL);
    }

    @Transactional
    public Resume updateResumeMetadata(String resumeId, String title, String candidateId, boolean isAdmin) {
        Resume resume = getResumeMetadata(resumeId, candidateId, isAdmin);

        if (title != null && !title.trim().isEmpty()) {
            resume.setTitle(title.trim());
        }

        return resumeRepository.save(resume);
    }

    @Transactional
    public void deleteResume(String resumeId, String candidateId, boolean isAdmin) {
        Resume resume = getResumeMetadata(resumeId, candidateId, isAdmin);

        storageProvider.delete(resume.getStorageKey());
        resumeRepository.delete(resume);
    }

    @Transactional
    public Resume activateResume(String resumeId, String candidateId) {
        Resume resumeToActivate = getResumeMetadata(resumeId, candidateId, false);

        if (resumeToActivate.isActive()) {
            return resumeToActivate;
        }

        resumeRepository.findByCandidateIdAndActiveTrue(candidateId).ifPresent(activeResume -> {
            activeResume.setActive(false);
            resumeRepository.save(activeResume);
        });

        resumeToActivate.setActive(true);
        return resumeRepository.save(resumeToActivate);
    }

    /**
     * Shared by both upload entry points (multipart and presigned-confirm) so version numbering,
     * active-flag logic, and title defaulting can never silently drift between the two flows.
     */
    private Resume createResumeRecord(String candidateId, String resumeId, String originalFilename,
                                       String contentType, Long fileSize, String storageKey, String title) {
        Optional<Resume> latestResume = resumeRepository.findTopByCandidateIdOrderByVersionDesc(candidateId);
        int version = latestResume.map(r -> r.getVersion() + 1).orElse(1);
        boolean shouldBeActive = resumeRepository.findByCandidateIdAndActiveTrue(candidateId).isEmpty();

        return Resume.builder()
                .resumeId(resumeId)
                .candidateId(candidateId)
                .fileName(resumeId + getExtension(originalFilename))
                .originalFileName(originalFilename)
                .fileType(contentType)
                .fileSize(fileSize)
                .storageType(activeStorageType)
                .storageKey(storageKey)
                .version(version)
                .active(shouldBeActive)
                .title(title != null && !title.isBlank() ? title : "Resume " + version)
                .parsingStatus(ParsingStatus.PROCESSING)
                .build();
    }

    /**
     * Runs off the request thread regardless of storage backend, and always re-downloads via the
     * storage provider rather than holding onto upload-time bytes — the same one path serves both
     * the multipart upload (LOCAL or S3) and the presigned-confirm upload (S3 only), and never
     * depends on a multipart temp file surviving into this async worker.
     */
    @Async
    public void parseAsync(String resumeId) {
        Resume resume = resumeRepository.findByResumeId(resumeId).orElse(null);
        if (resume == null) {
            log.warn("parseAsync called for unknown resumeId {}", resumeId);
            return;
        }

        try {
            String extractedText = downloadAndExtractText(resume);
            resume.setExtractedText(extractedText);

            var parsedData = atsServiceClient.parseResume(resume.getResumeId(), resume.getCandidateId(), extractedText);
            resume.setParsedData(parsedData); // null if ats-service was unreachable — rawText is still saved either way

            resume.setParsingStatus(ParsingStatus.COMPLETED);
        } catch (Exception e) {
            log.warn("Parsing failed for resumeId {}", resumeId, e);
            resume.setParsingStatus(ParsingStatus.FAILED);
        }

        resumeRepository.save(resume); // @EnableMongoAuditing (MongoConfig) refreshes updatedAt automatically

        String correlationId = UUID.randomUUID().toString();
        outboxEventFactory.saveResumeParsedEvent(resume, correlationId, resume.getCandidateId());
    }

    private String downloadAndExtractText(Resume resume) throws IOException {
        Resource fileResource = storageProvider.download(resume.getStorageKey());
        try (InputStream in = fileResource.getInputStream()) {
            return resumeParser.extractText(in, resume.getOriginalFileName());
        }
    }

    private String getExtension(String filename) {
        if (filename == null || !filename.contains(".")) {
            return "";
        }
        return filename.substring(filename.lastIndexOf("."));
    }
}
