package com.snaphirepro.resume.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

/**
 * S3 client beans, active only when {@code resume.storage.type=S3}. Credentials are never read
 * from application config or hardcoded — {@link DefaultCredentialsProvider} resolves them from
 * the standard AWS chain (environment variables, an IAM role when deployed on AWS infrastructure,
 * or a shared credentials file), exactly as AWS recommends and as this project's "never expose
 * AWS keys" constraint requires.
 */
@Configuration
@ConditionalOnProperty(name = "resume.storage.type", havingValue = "s3")
public class S3Config {

    @Value("${aws.s3.region}")
    private String region;

    @Bean
    public S3Client s3Client() {
        return S3Client.builder()
                .region(Region.of(region))
                .credentialsProvider(DefaultCredentialsProvider.create())
                .build();
    }

    @Bean
    public S3Presigner s3Presigner() {
        return S3Presigner.builder()
                .region(Region.of(region))
                .credentialsProvider(DefaultCredentialsProvider.create())
                .build();
    }
}
