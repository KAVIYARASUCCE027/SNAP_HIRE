# syntax=docker/dockerfile:1
#
# resume-service — Spring Boot (Java 21, Maven). Build context: this directory.
#   docker build -t snaphire/resume-service .
#
# There is no Maven wrapper in this repository, so the build stage uses the official Maven image
# (the same Maven 3.9 / Temurin 21 line the services are developed with).

# ---- Stage 1: build the executable jar -------------------------------------------------------
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /build

COPY pom.xml .
COPY src ./src

# The Maven repository lives in a BuildKit cache mount shared by every SnapHire Java image, so
# dependencies are downloaded once and never baked into a layer. sharing=locked serialises the
# Maven steps of parallel builds (a local repository is not safe for concurrent writers).
# Tests are not run here: they need MongoDB/RabbitMQ and belong in CI, not in the image build.
# The jar name is not hardcoded (it changes with the pom version); the build fails instead if the
# module does not produce exactly one executable jar.
RUN --mount=type=cache,id=snaphire-m2,target=/root/.m2,sharing=locked \
    mvn -B -ntp -Dmaven.test.skip=true package \
 && JAR="$(find target -maxdepth 1 -name '*.jar' ! -name '*-sources.jar' ! -name '*-javadoc.jar')" \
 && [ "$(printf '%s\n' "$JAR" | grep -c .)" -eq 1 ] \
 && cp "$JAR" application.jar

# Split the fat jar into layers so the dependency layers are reused between rebuilds.
RUN java -Djarmode=tools -jar application.jar extract --layers --destination extracted

# ---- Stage 2: runtime ------------------------------------------------------------------------
FROM eclipse-temurin:21-jre-jammy AS runtime

RUN groupadd --system --gid 10001 snaphire \
 && useradd --system --uid 10001 --gid snaphire --home-dir /app --shell /usr/sbin/nologin snaphire
WORKDIR /app

COPY --from=build --chown=snaphire:snaphire /build/extracted/dependencies/ ./
COPY --from=build --chown=snaphire:snaphire /build/extracted/spring-boot-loader/ ./
COPY --from=build --chown=snaphire:snaphire /build/extracted/snapshot-dependencies/ ./
COPY --from=build --chown=snaphire:snaphire /build/extracted/application/ ./

# Local-disk resume storage (RESUME_STORAGE_TYPE=local) needs a directory the non-root user can
# write to. Compose mounts a named volume here; it is unused when resumes are stored in S3.
RUN mkdir -p /data/resumes && chown snaphire:snaphire /data/resumes
VOLUME ["/data/resumes"]

# Heap is sized from the container memory limit rather than a hardcoded -Xmx.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60.0 -XX:+ExitOnOutOfMemoryError"

USER snaphire
EXPOSE 8088

# Spring Boot Actuator's health endpoint (exposed and unauthenticated in this service's own
# configuration). It aggregates the service's dependencies, so the container reports unhealthy
# while MongoDB or RabbitMQ is unreachable.
HEALTHCHECK --interval=15s --timeout=5s --start-period=120s --retries=5 \
    CMD curl --fail --silent --show-error --output /dev/null http://127.0.0.1:8088/actuator/health || exit 1

# Exec form: the JVM is PID 1 and receives SIGTERM directly, which triggers Spring Boot's
# graceful shutdown (the default since Boot 3.4).
ENTRYPOINT ["java", "-jar", "application.jar"]
