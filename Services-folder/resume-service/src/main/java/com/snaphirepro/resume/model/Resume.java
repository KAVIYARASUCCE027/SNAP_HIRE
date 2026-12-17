package com.snaphirepro.resume.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "resumes")
@CompoundIndexes({
    @CompoundIndex(name = "candidate_active_idx", def = "{'candidateId': 1, 'active': 1}"),
    @CompoundIndex(name = "candidate_version_idx", def = "{'candidateId': 1, 'version': 1}")
})
public class Resume {

    @Id
    private String id;

    @Indexed(unique = true)
    private String resumeId;

    @Indexed
    private String candidateId;

    private String fileName;
    private String originalFileName;
    private String fileType;
    private Long fileSize;

    private String storageType;
    private String storageKey;
    private String fileUrl;

    private Integer version;
    private boolean active;
    private String title;

    private String extractedText;
    private ParsingStatus parsingStatus;

    /** Structured data derived from extractedText — see {@link ParsedResumeData} for extraction confidence per field. */
    private ParsedResumeData parsedData;

    @CreatedDate
    private LocalDateTime createdAt;

    @LastModifiedDate
    private LocalDateTime updatedAt;
}
