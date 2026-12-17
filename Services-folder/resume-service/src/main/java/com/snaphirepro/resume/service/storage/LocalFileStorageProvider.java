package com.snaphirepro.resume.service.storage;

import com.snaphirepro.resume.exception.ResumeStorageException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardCopyOption;
import java.time.Duration;

/**
 * Default storage backend — active whenever {@code resume.storage.type} is LOCAL or unset, so
 * every existing dev setup keeps working unchanged. Mutually exclusive with {@link
 * S3FileStorageProvider} via this same property; both being active would leave Spring unable to
 * pick a single {@link ResumeStorageProvider} bean to inject.
 */
@Service
@ConditionalOnProperty(name = "resume.storage.type", havingValue = "local", matchIfMissing = true)
public class LocalFileStorageProvider implements ResumeStorageProvider {

    private final Path rootLocation;

    public LocalFileStorageProvider(@Value("${resume.storage.path:./uploads/resumes}") String storagePath) {
        this.rootLocation = Paths.get(storagePath).toAbsolutePath().normalize();
        try {
            Files.createDirectories(this.rootLocation);
        } catch (IOException e) {
            throw new ResumeStorageException("Could not initialize storage location", e);
        }
    }

    @Override
    public String upload(MultipartFile file, String candidateId, String resumeId) {
        if (file.isEmpty()) {
            throw new ResumeStorageException("Failed to store empty file.");
        }
        
        String originalFilename = StringUtils.cleanPath(file.getOriginalFilename() != null ? file.getOriginalFilename() : "");
        if (originalFilename.contains("..")) {
            throw new ResumeStorageException("Cannot store file with relative path outside current directory " + originalFilename);
        }
        
        String extension = "";
        int i = originalFilename.lastIndexOf('.');
        if (i > 0) {
            extension = originalFilename.substring(i);
        }

        try {
            Path candidateDir = this.rootLocation.resolve(candidateId);
            Files.createDirectories(candidateDir);
            
            String fileName = resumeId + extension;
            Path destinationFile = candidateDir.resolve(fileName).normalize().toAbsolutePath();
            
            if (!destinationFile.getParent().equals(candidateDir.toAbsolutePath())) {
                throw new ResumeStorageException("Cannot store file outside current directory.");
            }
            
            Files.copy(file.getInputStream(), destinationFile, StandardCopyOption.REPLACE_EXISTING);
            return candidateId + "/" + fileName; // Return relative storage key
            
        } catch (IOException e) {
            throw new ResumeStorageException("Failed to store file.", e);
        }
    }

    @Override
    public Resource download(String storageKey) {
        try {
            if (storageKey.contains("..")) {
                throw new ResumeStorageException("Cannot read file with relative path outside current directory.");
            }
            Path file = rootLocation.resolve(storageKey).normalize();
            Resource resource = new UrlResource(file.toUri());
            if (resource.exists() || resource.isReadable()) {
                return resource;
            } else {
                throw new ResumeStorageException("Could not read file: " + storageKey);
            }
        } catch (MalformedURLException e) {
            throw new ResumeStorageException("Could not read file: " + storageKey, e);
        }
    }

    @Override
    public void delete(String storageKey) {
        if (storageKey == null || storageKey.contains("..")) {
            return; // Safety first
        }
        try {
            Path file = rootLocation.resolve(storageKey).normalize();
            Files.deleteIfExists(file);
        } catch (IOException e) {
            throw new ResumeStorageException("Failed to delete file: " + storageKey, e);
        }
    }

    @Override
    public boolean exists(String storageKey) {
        if (storageKey == null || storageKey.contains("..")) {
            return false;
        }
        Path file = rootLocation.resolve(storageKey).normalize();
        return Files.exists(file);
    }

    @Override
    public PresignedUpload generateUploadUrl(String candidateId, String resumeId, String filename, String contentType) {
        throw new UnsupportedOperationException(
                "Direct-to-storage upload requires resume.storage.type=S3 — local dev uses the multipart POST /resumes endpoint instead.");
    }

    @Override
    public String generatePresignedDownloadUrl(String storageKey, Duration ttl) {
        throw new UnsupportedOperationException(
                "Presigned download URLs require resume.storage.type=S3 — local dev uses GET /resumes/{id}/download instead.");
    }
}
