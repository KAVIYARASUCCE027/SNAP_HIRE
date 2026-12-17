package com.snaphirepro.assessment.entity;

import java.util.EnumSet;
import java.util.Set;

/**
 * Everything that can appear on a candidate's proctoring timeline. The AI types correspond to the
 * cheating conditions of the standalone AI-Proctoring-System (now proctoring-service); browser
 * types are reported by the exam page itself; the rest are recorded by this service.
 */
public enum ProctoringEventType {
    // proctoring-service (webcam frame analysis)
    NO_FACE(ProctoringSeverity.MEDIUM, ProctoringEventSource.AI, "No face detected in the camera view"),
    MULTIPLE_PERSONS(ProctoringSeverity.HIGH, ProctoringEventSource.AI, "More than one person in the camera view"),
    PHONE_DETECTED(ProctoringSeverity.HIGH, ProctoringEventSource.AI, "Mobile phone detected"),
    LOOKING_AWAY(ProctoringSeverity.LOW, ProctoringEventSource.AI, "Looking away from the screen"),
    FACE_MISMATCH(ProctoringSeverity.HIGH, ProctoringEventSource.AI, "Face does not match the verified candidate"),

    // exam page (browser)
    TAB_SWITCH(ProctoringSeverity.MEDIUM, ProctoringEventSource.BROWSER, "Switched to another tab or minimized the exam"),
    WINDOW_BLUR(ProctoringSeverity.LOW, ProctoringEventSource.BROWSER, "Exam window lost focus"),
    FULLSCREEN_EXIT(ProctoringSeverity.MEDIUM, ProctoringEventSource.BROWSER, "Exited full-screen mode"),
    COPY_PASTE(ProctoringSeverity.MEDIUM, ProctoringEventSource.BROWSER, "Attempted to copy, cut or paste"),
    CAMERA_UNAVAILABLE(ProctoringSeverity.HIGH, ProctoringEventSource.BROWSER, "Camera was turned off or disconnected"),
    MICROPHONE_UNAVAILABLE(ProctoringSeverity.MEDIUM, ProctoringEventSource.BROWSER, "Microphone was turned off or disconnected"),
    // Loudness measured in the candidate's browser — the audio itself is never recorded or uploaded.
    NOISE_DETECTED(ProctoringSeverity.LOW, ProctoringEventSource.BROWSER, "Sustained talking or noise picked up by the microphone"),

    // this service
    RECRUITER_WARNING(ProctoringSeverity.LOW, ProctoringEventSource.RECRUITER, "Warning sent by the recruiter"),
    ATTEMPT_TERMINATED(ProctoringSeverity.HIGH, ProctoringEventSource.SYSTEM, "Assessment terminated");

    /** The only types a candidate's browser may report — everything else is decided server-side. */
    public static final Set<ProctoringEventType> BROWSER_REPORTABLE =
            EnumSet.of(TAB_SWITCH, WINDOW_BLUR, FULLSCREEN_EXIT, COPY_PASTE, CAMERA_UNAVAILABLE,
                    MICROPHONE_UNAVAILABLE, NOISE_DETECTED);

    private final ProctoringSeverity defaultSeverity;
    private final ProctoringEventSource source;
    private final String defaultMessage;

    ProctoringEventType(ProctoringSeverity defaultSeverity, ProctoringEventSource source, String defaultMessage) {
        this.defaultSeverity = defaultSeverity;
        this.source = source;
        this.defaultMessage = defaultMessage;
    }

    public ProctoringSeverity getDefaultSeverity() {
        return defaultSeverity;
    }

    public ProctoringEventSource getSource() {
        return source;
    }

    public String getDefaultMessage() {
        return defaultMessage;
    }

    /** Recruiter warnings and the termination record describe what was DONE about violations —
     * counting them as violations too would double-count the same incident in the risk score. */
    public boolean isViolation() {
        return this != RECRUITER_WARNING && this != ATTEMPT_TERMINATED;
    }
}
