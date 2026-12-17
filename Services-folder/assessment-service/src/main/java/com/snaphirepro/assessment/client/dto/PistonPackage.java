package com.snaphirepro.assessment.client.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

/** One entry of Piston's GET /api/v2/packages: a runtime package and whether it is installed. */
@Data
@JsonIgnoreProperties(ignoreUnknown = true)
public class PistonPackage {
    private String language;
    @JsonProperty("language_version")
    private String languageVersion;
    private boolean installed;
}
