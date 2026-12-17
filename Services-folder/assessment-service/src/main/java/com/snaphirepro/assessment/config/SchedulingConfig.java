package com.snaphirepro.assessment.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Enables AttemptExpiryScheduler's periodic sweep and binds ProctoringProperties and PistonProperties. */
@Configuration
@EnableScheduling
@EnableConfigurationProperties({ProctoringProperties.class, PistonProperties.class})
public class SchedulingConfig {
}
