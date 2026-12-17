package com.snaphirepro.assessment.config;

import com.snaphirepro.assessment.service.CodeLanguage;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.Map;

/**
 * The code runner (engineer-man/piston) that judges coding and debugging answers. Time and memory
 * limits come from each question; these are service-wide settings.
 *
 * @param url                     Piston's base URL, on the internal network only
 * @param connectTimeoutMs        connect timeout per call
 * @param readTimeoutMs           read timeout per call; one call is one test case: compile + run
 * @param maxConcurrentExecutions Piston jobs this service runs at once, across all candidates
 * @param maxCodeBytes            the largest source file accepted
 * @param maxInputBytes           the largest custom input accepted
 * @param installRuntimes         on startup, install any language runtime Piston is missing
 * @param versions                runtime version per language id (python, java, cpp, javascript)
 */
@ConfigurationProperties(prefix = "piston")
public record PistonProperties(
        String url,
        int connectTimeoutMs,
        int readTimeoutMs,
        int maxConcurrentExecutions,
        int maxCodeBytes,
        int maxInputBytes,
        boolean installRuntimes,
        Map<String, String> versions) {

    public String versionFor(CodeLanguage language) {
        String configured = versions != null ? versions.get(language.id()) : null;
        return configured != null && !configured.isBlank() ? configured.trim() : language.defaultVersion();
    }
}
