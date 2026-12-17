package com.snaphirepro.resume.service.storage;

import org.springframework.core.io.Resource;
import org.springframework.web.multipart.MultipartFile;

import java.time.Duration;

public interface ResumeStorageProvider {
    String upload(MultipartFile file, String candidateId, String resumeId);
    Resource download(String storageKey);
    void delete(String storageKey);
    boolean exists(String storageKey);

    /**
     * Descriptor for a direct-to-storage upload: the candidate's browser PUTs file bytes straight
     * to {@code uploadUrl} (never through this service), which is later confirmed via
     * {@code storageKey}. Only meaningful for providers that support it (S3); {@link
     * LocalFileStorageProvider} throws — local dev keeps using the existing multipart endpoint.
     */
    record PresignedUpload(String uploadUrl, String storageKey, String requiredContentTypeHeader) {}

    /**
     * Issues a presigned PUT URL for a not-yet-uploaded resume. Only supported by providers with
     * a real presigning mechanism (S3).
     */
    PresignedUpload generateUploadUrl(String candidateId, String resumeId, String filename, String contentType);

    /**
     * Short-lived, view-only URL a recruiter's browser can open directly — no permanent public
     * URL, nothing proxied through this JVM. Only supported by providers with a real presigning
     * mechanism (S3); {@link LocalFileStorageProvider} throws, and callers should fall back to
     * the existing byte-proxying {@link #download(String)} path in that mode.
     */
    String generatePresignedDownloadUrl(String storageKey, Duration ttl);
}
