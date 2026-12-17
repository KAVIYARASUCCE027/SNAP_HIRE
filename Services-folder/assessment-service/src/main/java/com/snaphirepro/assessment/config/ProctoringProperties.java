package com.snaphirepro.assessment.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * `proctoring.*` in application.yml — see the comments there for what each value controls.
 *
 * @param serviceUrl                      proctoring-service base URL (the Python detection pipeline)
 * @param frameIntervalSeconds            how often the exam page uploads a webcam frame
 * @param eventCooldownSeconds            min gap between two recorded AI events of the same type
 * @param browserEventCooldownSeconds     same, for browser-reported events (just de-duplicates blur + visibilitychange firing together)
 * @param faceMismatchTerminateThreshold  consecutive impostor frames that end the attempt; 0 disables
 * @param staleFeedSeconds                no frame for this long = the monitor shows the feed as stale
 * @param maxImageBytes                   upper bound on one uploaded frame, as base64 characters
 * @param allowWithoutAnalysis            local development only: when proctoring-service is unreachable,
 *                                        verify without face analysis and skip frame analysis instead of
 *                                        blocking the exam. Never enable where candidates are really assessed.
 */
@ConfigurationProperties(prefix = "proctoring")
public record ProctoringProperties(
        String serviceUrl,
        int connectTimeoutMs,
        int readTimeoutMs,
        int frameIntervalSeconds,
        int eventCooldownSeconds,
        int browserEventCooldownSeconds,
        int faceMismatchTerminateThreshold,
        int staleFeedSeconds,
        int maxImageBytes,
        boolean allowWithoutAnalysis) {
}
