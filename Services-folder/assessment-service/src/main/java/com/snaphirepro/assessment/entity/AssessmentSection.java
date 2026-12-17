package com.snaphirepro.assessment.entity;

import lombok.Builder;
import lombok.Data;

import java.util.ArrayList;
import java.util.List;

/** Embedded within an AssessmentTemplate — a named, ordered group of questions (e.g. "MCQ Round",
 * "Coding Round"). Sections have no independent lifecycle outside their template. */
@Data
@Builder
public class AssessmentSection {
    private String sectionId;
    private String title;
    private String description;
    private int order;
    @Builder.Default
    private List<AssessmentQuestion> questions = new ArrayList<>();
}
