package com.snaphirepro.resume.service.storage;

import com.snaphirepro.resume.exception.ResumeStorageException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.io.IOException;
import java.time.Duration;
import java.util.List;

/**
 * S3-backed storage, active only when {@code resume.storage.type=S3}. The bucket must remain
 * private (no public-read policy, no ACLs) — every read goes through a short-lived presigned URL
 * generated here, never a permanent object URL.
 *
 * Supports both the existing multipart upload endpoint (bytes proxied through this service, same
 * as {@link LocalFileStorageProvider}, so the current Resume Management UI keeps working
 * unchanged once S3 credentials are supplied) and the newer presigned-PUT flow (browser uploads
 * directly to S3, skipping this JVM entirely) via {@link #generateUploadUrl}.
 */
@Slf4j
@Service
@RequiredArgsConstructor
@ConditionalOnProperty(name = "resume.storage.type", havingValue = "s3")
public class S3FileStorageProvider implements ResumeStorageProvider {

    private static final List<String> ALLOWED_EXTENSIONS = List.of(".pdf", ".doc", ".docx");
    private static final Duration DEFAULT_PRESIGN_TTL = Duration.ofMinutes(10);

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;

    @Value("${aws.s3.bucket}")
    private String bucket;

    @Override
    public String upload(MultipartFile file, String candidateId, String resumeId) {
        if (file.isEmpty()) {
            throw new ResumeStorageException("Failed to store empty file.");
        }
        String extension = safeExtension(file.getOriginalFilename());
        String storageKey = buildStorageKey(candidateId, resumeId, extension);

        try {
            s3Client.putObject(
                    PutObjectRequest.builder()
                            .bucket(bucket)
                            .key(storageKey)
                            .contentType(file.getContentType())
                            .build(),
                    RequestBody.fromInputStream(file.getInputStream(), file.getSize()));
            return storageKey;
        } catch (IOException e) {
            throw new ResumeStorageException("Failed to upload file to S3.", e);
        }
    }

    @Override
    public Resource download(String storageKey) {
        try {
            var object = s3Client.getObject(GetObjectRequest.builder().bucket(bucket).key(storageKey).build());
            return new InputStreamResource(object);
        } catch (NoSuchKeyException e) {
            throw new ResumeStorageException("Could not read file: " + storageKey, e);
        }
    }

    @Override
    public void delete(String storageKey) {
        if (storageKey == null) return;
        s3Client.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(storageKey).build());
    }

    @Override
    public boolean exists(String storageKey) {
        if (storageKey == null) return false;
        try {
            s3Client.headObject(HeadObjectRequest.builder().bucket(bucket).key(storageKey).build());
            return true;
        } catch (NoSuchKeyException e) {
            return false;
        }
    }

    @Override
    public PresignedUpload generateUploadUrl(String candidateId, String resumeId, String filename, String contentType) {
        String extension = safeExtension(filename);
        String storageKey = buildStorageKey(candidateId, resumeId, extension);

        PresignedPutObjectRequest presigned = s3Presigner.presignPutObject(PutObjectPresignRequest.builder()
                .signatureDuration(DEFAULT_PRESIGN_TTL)
                .putObjectRequest(PutObjectRequest.builder()
                        .bucket(bucket)
                        .key(storageKey)
                        .contentType(contentType)
                        .build())
                .build());

        return new PresignedUpload(presigned.url().toString(), storageKey, contentType);
    }

    @Override
    public String generatePresignedDownloadUrl(String storageKey, Duration ttl) {
        GetObjectPresignRequest request = GetObjectPresignRequest.builder()
                .signatureDuration(ttl != null ? ttl : DEFAULT_PRESIGN_TTL)
                .getObjectRequest(GetObjectRequest.builder().bucket(bucket).key(storageKey).build())
                .build();
        return s3Presigner.presignGetObject(request).url().toString();
    }

    /**
     * candidateId/resumeId are already server-generated UUIDs (never user input), so the only
     * untrusted input here is the extension — validated against an allowlist and never used to
     * build a path, only appended to an already-safe key. Filename itself is discarded (not
     * trusted for the storage key), matching {@link LocalFileStorageProvider}'s approach of never
     * writing user-supplied path segments to storage.
     */
    private String buildStorageKey(String candidateId, String resumeId, String extension) {
        return "resumes/" + candidateId + "/" + resumeId + "/" + resumeId + extension;
    }

    private String safeExtension(String originalFilename) {
        String cleaned = StringUtils.cleanPath(originalFilename != null ? originalFilename : "");
        int i = cleaned.lastIndexOf('.');
        String extension = (i > 0) ? cleaned.substring(i).toLowerCase() : "";
        if (!ALLOWED_EXTENSIONS.contains(extension)) {
            throw new ResumeStorageException("Unsupported file extension: " + extension);
        }
        return extension;
    }
}
