package com.snaphirepro.assessment.service;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

/**
 * The languages candidates can code in (ids as stored in allowedLanguages) and how each runs on
 * Piston.
 *
 * A question's time limit is the C++ budget. The other languages get more time, the way HackerRank
 * and LeetCode apply per-language limits, so a correct solution isn't failed for its runtime's
 * start-up. Java needs the most: Piston runs it through the single-file launcher (`java Main.java`),
 * which compiles inside the run itself. Memory limits get a floor for the same reason: the JVM and
 * V8 need some memory before the candidate's code allocates anything.
 */
public enum CodeLanguage {

    PYTHON("python", "Python", "python", "python", "3.12.0", "main.py", 3.0, 200, 1.0, 64, List.of("py", "python3")),
    // Piston's java run script renames the file to <name>.java, so the name has no extension. The JVM
    // starts multi-threaded and compiles inside the run: a trivial program used 3.6 s CPU in 2.7 s.
    JAVA("java", "Java", "java", "java", "15.0.2", "Main", 2.0, 2500, 1.5, 512, List.of()),
    // Piston's gcc compile script appends .cpp and builds with g++ -std=c++17.
    CPP("cpp", "C++", "c++", "gcc", "10.2.0", "main", 1.0, 100, 1.0, 32, List.of("c++", "g++")),
    JAVASCRIPT("javascript", "JavaScript", "javascript", "node", "20.11.1", "main.js", 2.0, 300, 1.2, 128, List.of("js", "node"));

    private final String id;
    private final String label;
    private final String pistonLanguage;
    private final String pistonPackage;
    private final String defaultVersion;
    private final String fileName;
    private final double timeMultiplier;
    private final int startupAllowanceMs;
    private final double cpuTimeFactor;
    private final int minMemoryMb;
    private final List<String> aliases;

    CodeLanguage(String id, String label, String pistonLanguage, String pistonPackage, String defaultVersion, String fileName,
                 double timeMultiplier, int startupAllowanceMs, double cpuTimeFactor, int minMemoryMb, List<String> aliases) {
        this.id = id;
        this.label = label;
        this.pistonLanguage = pistonLanguage;
        this.pistonPackage = pistonPackage;
        this.defaultVersion = defaultVersion;
        this.fileName = fileName;
        this.timeMultiplier = timeMultiplier;
        this.startupAllowanceMs = startupAllowanceMs;
        this.cpuTimeFactor = cpuTimeFactor;
        this.minMemoryMb = minMemoryMb;
        this.aliases = aliases;
    }

    /** As used by the API and in allowedLanguages: python, java, cpp, javascript. */
    public String id() {
        return id;
    }

    public String label() {
        return label;
    }

    /** The runtime name Piston executes with. */
    public String pistonLanguage() {
        return pistonLanguage;
    }

    /** The Piston package that provides the runtime (gcc provides c++, node provides javascript). */
    public String pistonPackage() {
        return pistonPackage;
    }

    public String defaultVersion() {
        return defaultVersion;
    }

    public String fileName() {
        return fileName;
    }

    public double timeMultiplier() {
        return timeMultiplier;
    }

    public int startupAllowanceMs() {
        return startupAllowanceMs;
    }

    /** CPU time allowed per unit of wall time: above 1 for runtimes that start with several threads. */
    public double cpuTimeFactor() {
        return cpuTimeFactor;
    }

    public int minMemoryMb() {
        return minMemoryMb;
    }

    public static Optional<CodeLanguage> fromId(String value) {
        if (value == null || value.isBlank()) {
            return Optional.empty();
        }
        String key = value.trim().toLowerCase(Locale.ROOT);
        return Arrays.stream(values()).filter(l -> l.id.equals(key) || l.aliases.contains(key)).findFirst();
    }

    public static List<String> ids() {
        return Arrays.stream(values()).map(CodeLanguage::id).toList();
    }
}
