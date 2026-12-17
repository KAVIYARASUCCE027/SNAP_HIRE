package com.snaphirepro.assessment.config;

import com.snaphirepro.assessment.client.PistonClient;
import com.snaphirepro.assessment.client.dto.PistonPackage;
import com.snaphirepro.assessment.exception.CodeExecutionUnavailableException;
import com.snaphirepro.assessment.service.CodeLanguage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.List;

/**
 * Piston starts with no language runtimes. On startup (piston.install-runtimes), this installs any
 * configured runtime that is missing, in the background so the service starts at once. The first
 * start downloads them into Piston's packages volume (gcc and Java are the large ones); later starts
 * find them installed and do nothing.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PistonRuntimeInstaller {

    private static final int ATTEMPTS = 30;
    private static final Duration RETRY_DELAY = Duration.ofSeconds(20);

    private final PistonClient piston;
    private final PistonProperties properties;

    @EventListener(ApplicationReadyEvent.class)
    public void onReady() {
        if (!properties.installRuntimes()) {
            return;
        }
        Thread thread = new Thread(this::installWithRetries, "piston-runtime-installer");
        thread.setDaemon(true);
        thread.start();
    }

    void installWithRetries() {
        for (int attempt = 1; attempt <= ATTEMPTS; attempt++) {
            try {
                installMissing();
                return;
            } catch (CodeExecutionUnavailableException e) {
                log.info("Piston not ready ({}), retrying in {} s", e.getMessage(), RETRY_DELAY.toSeconds());
                try {
                    Thread.sleep(RETRY_DELAY.toMillis());
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
        log.warn("Gave up installing Piston runtimes: coding questions can't be run until they are installed");
    }

    void installMissing() {
        List<PistonPackage> packages = piston.packages();
        for (CodeLanguage language : CodeLanguage.values()) {
            String version = properties.versionFor(language);
            boolean installed = packages.stream().anyMatch(p -> language.pistonPackage().equals(p.getLanguage())
                    && version.equals(p.getLanguageVersion()) && p.isInstalled());
            if (installed) {
                continue;
            }
            log.info("Installing Piston runtime {} {} for {} (downloads once into Piston's packages volume)",
                    language.pistonPackage(), version, language.label());
            try {
                piston.installPackage(language.pistonPackage(), version);
                log.info("Installed {} {}", language.pistonPackage(), version);
            } catch (CodeExecutionUnavailableException e) {
                // One runtime failing (a bad version, a download error) must not stop the others.
                log.warn("Could not install {} {}: {}", language.pistonPackage(), version, e.getMessage());
            }
        }
    }
}
