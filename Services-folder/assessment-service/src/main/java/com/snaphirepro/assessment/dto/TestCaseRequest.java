package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class TestCaseRequest {
    @NotNull
    private Boolean hidden;
    private String input;
    private String expectedOutput;
    /** Only meaningful when hidden=false — shown to the candidate as a worked example. */
    private String explanation;
    /** Boxed so an update that omits it preserves the test case's existing marks rather than
     * silently zeroing it out; defaults to 0 only when adding a brand-new test case. */
    private Double marks;
}
