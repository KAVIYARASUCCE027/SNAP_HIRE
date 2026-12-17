package com.snaphirepro.resume.model;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;

/**
 * Structured data deterministically extracted from a resume's Tika-extracted text by
 * {@link com.snaphirepro.resume.service.parser.StructuredResumeExtractor}, feeding the ATS
 * scoring engine in ai-service. Embedded on {@link Resume#parsedData} alongside — never in place
 * of — the original file and raw {@code extractedText}.
 *
 * Extraction confidence varies by field: email/phone/skills/education/yearsOfExperience come from
 * reliable regex + dictionary matching; fullName/experience/projects/certifications are
 * best-effort heuristics over free-form resume text and should be treated as such by callers.
 *
 * Every class here needs a no-args constructor: AtsServiceClient reads ats-service's JSON into it
 * with Jackson. With only {@code @Builder} (which leaves just a package-private all-args
 * constructor) that read failed for every resume, so parsedData was silently saved as null.
 * The all-args constructor stays package-private, for the builder only: were it public, Jackson
 * would pick it as the creator and pass null for any list missing from the JSON, instead of the
 * empty-list {@code @Builder.Default} values the no-args constructor keeps.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor(access = AccessLevel.PACKAGE)
public class ParsedResumeData {

    private String fullName;
    private String email;
    private String phone;
    private String location;

    @Builder.Default
    private List<String> skills = List.of();
    @Builder.Default
    private List<String> programmingLanguages = List.of();
    @Builder.Default
    private List<String> frameworks = List.of();
    @Builder.Default
    private List<String> databases = List.of();
    @Builder.Default
    private List<String> cloudTechnologies = List.of();
    @Builder.Default
    private List<String> tools = List.of();

    @Builder.Default
    private List<Education> education = List.of();
    @Builder.Default
    private List<Experience> experience = List.of();
    @Builder.Default
    private List<Project> projects = List.of();
    @Builder.Default
    private List<String> certifications = List.of();
    @Builder.Default
    private List<String> achievements = List.of();

    /** Best-effort estimate; null when no reliable signal (explicit "X years" phrase or date range) was found. */
    private Double yearsOfExperience;

    private Instant extractedAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor(access = AccessLevel.PACKAGE)
    public static class Education {
        private String degree; // canonical, e.g. "BTech" — from the same dictionary as job-service's QualificationExtractor
        private String branch; // canonical, e.g. "CSE"
        private String institution;
        /** Raw text as found (e.g. "8.4 CGPA" or "82%") — deliberately not normalized to one scale. */
        private String gradeText;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor(access = AccessLevel.PACKAGE)
    public static class Experience {
        private String jobTitle;
        private String company;
        private String rawLine; // the source line(s) this was extracted from, for recruiter verification
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor(access = AccessLevel.PACKAGE)
    public static class Project {
        private String name;
        @Builder.Default
        private List<String> technologies = List.of();
        private String description;
    }
}
