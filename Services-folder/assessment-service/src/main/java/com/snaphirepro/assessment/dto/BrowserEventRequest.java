package com.snaphirepro.assessment.dto;

import com.snaphirepro.assessment.entity.ProctoringEventType;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class BrowserEventRequest {
    /** Must be one of ProctoringEventType.BROWSER_REPORTABLE — enforced in ProctoringService. */
    @NotNull
    private ProctoringEventType type;

    @Size(max = 300)
    private String detail;
}
