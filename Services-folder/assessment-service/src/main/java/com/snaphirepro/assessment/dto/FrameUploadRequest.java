package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class FrameUploadRequest {
    /** A webcam still as a data:image/jpeg;base64 URL (canvas.toDataURL). Size is checked against
     * proctoring.max-image-bytes in ProctoringService. */
    @NotBlank
    private String image;
}
