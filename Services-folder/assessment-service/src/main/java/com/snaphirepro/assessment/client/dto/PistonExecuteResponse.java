package com.snaphirepro.assessment.client.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

/**
 * Piston's POST /api/v2/execute response. `compile` is present only for languages with a separate
 * compile stage (C++ here). On failure isolate reports a status: TO (time limit), RE (runtime
 * error), SG (killed by a signal), XX (sandbox error), OL/EL (stdout/stderr over the size limit).
 */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class PistonExecuteResponse {
    private String language;
    private String version;
    private Stage compile;
    private Stage run;
    /** Set instead of the stages when Piston rejected the job. */
    private String message;

    @Data
    @JsonIgnoreProperties(ignoreUnknown = true)
    public static class Stage {
        private String stdout;
        private String stderr;
        private String output;
        private Integer code;
        private String signal;
        /** Peak memory, bytes. */
        private Long memory;
        private String message;
        private String status;
        /** Milliseconds. */
        @JsonProperty("cpu_time")
        private Double cpuTime;
        /** Milliseconds. */
        @JsonProperty("wall_time")
        private Double wallTime;
    }
}
