package com.snaphirepro.resume.dto;

import com.snaphirepro.resume.model.ParsedResumeData;
import com.snaphirepro.resume.model.ParsingStatus;
import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Builder
public class ResumeResponse {
    private String resumeId;
    private String candidateId;
    private String fileName;
    private String originalFileName;
    private String fileType;
    private Long fileSize;
    private Integer version;
    private boolean active;
    private String title;
    private ParsingStatus parsingStatus;
    private LocalDateTime createdAt;
    private LocalDateTime updatedAt;

    // Required by AI Service
    private String rawText;

    // Structured extraction — populated once async parsing completes
    private ParsedResumeData parsedData;
}
