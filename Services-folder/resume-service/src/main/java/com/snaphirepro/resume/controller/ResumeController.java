package com.snaphirepro.resume.controller;

import com.snaphirepro.resume.dto.ConfirmUploadRequest;
import com.snaphirepro.resume.dto.PresignedUploadResponse;
import com.snaphirepro.resume.dto.ResumeResponse;
import com.snaphirepro.resume.dto.UploadUrlRequest;
import com.snaphirepro.resume.model.Resume;
import com.snaphirepro.resume.service.ResumeService;
import com.snaphirepro.resume.service.storage.ResumeStorageProvider;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@RestController
@RequestMapping("/api/v1/resumes")
@RequiredArgsConstructor
public class ResumeController {

    private final ResumeService resumeService;

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<ResumeResponse> uploadResume(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "title", required = false) String title,
            Authentication authentication) {
        
        String candidateId = authentication.getName(); // JWT sub
        Resume resume = resumeService.uploadResume(file, candidateId, title);
        return ResponseEntity.status(HttpStatus.CREATED).body(mapToResponse(resume, false));
    }

    /**
     * Step 1 of the direct-to-S3 upload flow — issues a presigned PUT URL. Only meaningful when
     * resume.storage.type=S3; local dev keeps using the multipart {@code POST /resumes} above.
     */
    @PostMapping("/upload-url")
    public ResponseEntity<PresignedUploadResponse> getUploadUrl(
            @Valid @RequestBody UploadUrlRequest request,
            Authentication authentication) {

        String candidateId = authentication.getName();
        ResumeStorageProvider.PresignedUpload presigned =
                resumeService.initiateUpload(candidateId, request.getFilename(), request.getContentType());

        return ResponseEntity.ok(PresignedUploadResponse.builder()
                .uploadUrl(presigned.uploadUrl())
                .storageKey(presigned.storageKey())
                .requiredContentTypeHeader(presigned.requiredContentTypeHeader())
                .build());
    }

    /** Step 2 — confirms the direct-to-S3 upload completed and kicks off async parsing. */
    @PostMapping("/confirm")
    public ResponseEntity<ResumeResponse> confirmUpload(
            @Valid @RequestBody ConfirmUploadRequest request,
            Authentication authentication) {

        String candidateId = authentication.getName();
        Resume resume = resumeService.confirmUpload(candidateId, request.getStorageKey(),
                request.getOriginalFilename(), request.getContentType(), request.getFileSize(), request.getTitle());
        return ResponseEntity.status(HttpStatus.CREATED).body(mapToResponse(resume, false));
    }

    @GetMapping("/me")
    public ResponseEntity<List<ResumeResponse>> getMyResumes(Authentication authentication) {
        String candidateId = authentication.getName();
        List<Resume> resumes = resumeService.getCandidateResumes(candidateId);
        List<ResumeResponse> responses = resumes.stream()
                .map(r -> mapToResponse(r, false)) // Do not return rawText in list to save bandwidth
                .collect(Collectors.toList());
        return ResponseEntity.ok(responses);
    }

    @GetMapping("/{resumeId}")
    public ResponseEntity<ResumeResponse> getResume(
            @PathVariable String resumeId,
            Authentication authentication) {
        
        String userId = authentication.getName();
        boolean isAdminOrRecruiter = hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_RECRUITER");
        
        Resume resume = resumeService.getResumeMetadata(resumeId, userId, isAdminOrRecruiter);
        return ResponseEntity.ok(mapToResponse(resume, true)); // Include rawText for AI integration
    }

    @GetMapping("/{resumeId}/download")
    public ResponseEntity<Resource> downloadResume(
            @PathVariable String resumeId,
            Authentication authentication) {
        
        String userId = authentication.getName();
        boolean isAdminOrRecruiter = hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_RECRUITER");
        
        Resume resume = resumeService.getResumeMetadata(resumeId, userId, isAdminOrRecruiter);
        Resource fileResource = resumeService.downloadResume(resumeId, userId, isAdminOrRecruiter);
        
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType(resume.getFileType()))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + resume.getOriginalFileName() + "\"")
                .body(fileResource);
    }

    /**
     * Short-lived, view-only link for the recruiter (or the owning candidate) to open the resume
     * directly in the browser — no bytes proxied through this JVM, no permanent public S3 URL.
     * Only available in S3 mode; {@code GET /{resumeId}/download} above remains the local-dev path.
     */
    @GetMapping("/{resumeId}/view-url")
    public ResponseEntity<Map<String, String>> getViewUrl(
            @PathVariable String resumeId,
            Authentication authentication) {

        String userId = authentication.getName();
        boolean isAdminOrRecruiter = hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_RECRUITER");

        String url = resumeService.getPresignedViewUrl(resumeId, userId, isAdminOrRecruiter);
        return ResponseEntity.ok(Map.of("url", url));
    }

    @PutMapping("/{resumeId}")
    public ResponseEntity<ResumeResponse> updateResume(
            @PathVariable String resumeId,
            @RequestBody Map<String, String> body,
            Authentication authentication) {
        
        String userId = authentication.getName();
        boolean isAdmin = hasRole(authentication, "ROLE_ADMIN");
        
        Resume resume = resumeService.updateResumeMetadata(resumeId, body.get("title"), userId, isAdmin);
        return ResponseEntity.ok(mapToResponse(resume, false));
    }

    @DeleteMapping("/{resumeId}")
    public ResponseEntity<Void> deleteResume(
            @PathVariable String resumeId,
            Authentication authentication) {
        
        String userId = authentication.getName();
        boolean isAdmin = hasRole(authentication, "ROLE_ADMIN");
        
        resumeService.deleteResume(resumeId, userId, isAdmin);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{resumeId}/activate")
    public ResponseEntity<ResumeResponse> activateResume(
            @PathVariable String resumeId,
            Authentication authentication) {
        
        String candidateId = authentication.getName();
        Resume resume = resumeService.activateResume(resumeId, candidateId);
        return ResponseEntity.ok(mapToResponse(resume, false));
    }

    // INTERNAL ENDPOINT for AI Service
    @GetMapping("/candidate/{candidateId}")
    public ResponseEntity<ResumeResponse> getActiveCandidateResume(
            @PathVariable String candidateId,
            Authentication authentication) {
        
        String currentUserId = authentication.getName();
        boolean isAdminOrRecruiter = hasRole(authentication, "ROLE_ADMIN") || hasRole(authentication, "ROLE_RECRUITER");
        
        Resume resume = resumeService.getActiveResumeForCandidate(candidateId, currentUserId, isAdminOrRecruiter);
        return ResponseEntity.ok(mapToResponse(resume, true));
    }

    private boolean hasRole(Authentication authentication, String role) {
        return authentication.getAuthorities().stream()
                .map(GrantedAuthority::getAuthority)
                .anyMatch(r -> r.equals(role));
    }

    private ResumeResponse mapToResponse(Resume resume, boolean includeRawText) {
        return ResumeResponse.builder()
                .resumeId(resume.getResumeId())
                .candidateId(resume.getCandidateId())
                .fileName(resume.getFileName())
                .originalFileName(resume.getOriginalFileName())
                .fileType(resume.getFileType())
                .fileSize(resume.getFileSize())
                .version(resume.getVersion())
                .active(resume.isActive())
                .title(resume.getTitle())
                .parsingStatus(resume.getParsingStatus())
                .createdAt(resume.getCreatedAt())
                .updatedAt(resume.getUpdatedAt())
                .rawText(includeRawText ? resume.getExtractedText() : null)
                .parsedData(resume.getParsedData())
                .build();
    }
}
