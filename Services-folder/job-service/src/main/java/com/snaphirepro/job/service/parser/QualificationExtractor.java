package com.snaphirepro.job.service.parser;

import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Deterministic degree/branch extraction from the free-text {@code qualifications} bullets a
 * recruiter types when creating a job (e.g. "Bachelor's degree in Computer Science or IT").
 *
 * This intentionally does NOT call an LLM: education requirements are a hard-eligibility signal
 * the ATS engine (ai-service) treats as a deterministic rule, so the extraction that feeds it
 * must be equally deterministic and reproducible — a static alias dictionary + word-boundary
 * matching, not a model that could "invent" a degree the recruiter never wrote.
 *
 * Keeps "JD structuring" a job-service concern: requiredDegrees/requiredBranches are persisted
 * on the Job itself, so the ATS scorer in ai-service consumes already-structured fields instead
 * of re-parsing this same free text a second time in a different language.
 */
@Component
public class QualificationExtractor {

    /** variant/alias (lowercase) -> canonical degree label */
    private static final Map<String, String> DEGREE_ALIASES = new LinkedHashMap<>();
    /** variant/alias (lowercase) -> canonical branch label */
    private static final Map<String, String> BRANCH_ALIASES = new LinkedHashMap<>();

    static {
        putAll(DEGREE_ALIASES, "BE", "be", "b.e", "b.e.", "bachelor of engineering");
        putAll(DEGREE_ALIASES, "BTech", "btech", "b.tech", "b.tech.", "bachelor of technology");
        putAll(DEGREE_ALIASES, "ME", "me", "m.e", "m.e.", "master of engineering");
        putAll(DEGREE_ALIASES, "MTech", "mtech", "m.tech", "m.tech.", "master of technology");
        putAll(DEGREE_ALIASES, "BSc", "bsc", "b.sc", "b.sc.", "bachelor of science");
        putAll(DEGREE_ALIASES, "MSc", "msc", "m.sc", "m.sc.", "master of science");
        putAll(DEGREE_ALIASES, "BCA", "bca", "bachelor of computer applications");
        putAll(DEGREE_ALIASES, "MCA", "mca", "master of computer applications");
        putAll(DEGREE_ALIASES, "MBA", "mba", "master of business administration");
        putAll(DEGREE_ALIASES, "PhD", "phd", "ph.d", "ph.d.", "doctorate");
        putAll(DEGREE_ALIASES, "Diploma", "diploma");
        // Generic "Bachelor's/Master's degree" phrasing carries a real signal (degree LEVEL)
        // even with no specific abbreviation given.
        putAll(DEGREE_ALIASES, "Bachelor's", "bachelor's degree", "bachelors degree", "bachelor degree", "undergraduate degree");
        putAll(DEGREE_ALIASES, "Master's", "master's degree", "masters degree", "master degree", "postgraduate degree");

        putAll(BRANCH_ALIASES, "CSE", "cse", "computer science", "computer science and engineering", "computer science engineering");
        putAll(BRANCH_ALIASES, "IT", "information technology");
        putAll(BRANCH_ALIASES, "ECE", "ece", "electronics and communication", "electronics & communication", "electronics and communication engineering");
        putAll(BRANCH_ALIASES, "EEE", "eee", "electrical and electronics", "electrical & electronics");
        putAll(BRANCH_ALIASES, "EE", "electrical engineering");
        putAll(BRANCH_ALIASES, "Mechanical", "mechanical", "mechanical engineering");
        putAll(BRANCH_ALIASES, "Civil", "civil", "civil engineering");
        putAll(BRANCH_ALIASES, "IS", "information systems", "information science");
        putAll(BRANCH_ALIASES, "AI/ML", "artificial intelligence", "machine learning", "ai and ml", "ai & ml", "aiml");
        putAll(BRANCH_ALIASES, "Data Science", "data science");
    }

    private static void putAll(Map<String, String> target, String canonical, String... aliases) {
        for (String alias : aliases) {
            target.put(alias, canonical);
        }
    }

    /** Extracted from qualification bullet text; both lists are de-duplicated, insertion-ordered. */
    public record QualificationSignals(List<String> degrees, List<String> branches) {
    }

    public QualificationSignals extract(List<String> qualifications) {
        if (qualifications == null || qualifications.isEmpty()) {
            return new QualificationSignals(List.of(), List.of());
        }

        String joined = String.join(" . ", qualifications).toLowerCase();

        Set<String> degrees = new LinkedHashSet<>();
        Set<String> branches = new LinkedHashSet<>();

        for (Map.Entry<String, String> entry : DEGREE_ALIASES.entrySet()) {
            if (containsToken(joined, entry.getKey())) {
                degrees.add(entry.getValue());
            }
        }
        for (Map.Entry<String, String> entry : BRANCH_ALIASES.entrySet()) {
            if (containsToken(joined, entry.getKey())) {
                branches.add(entry.getValue());
            }
        }

        return new QualificationSignals(List.copyOf(degrees), List.copyOf(branches));
    }

    /**
     * Word-boundary containment check so "IT" doesn't match inside "Digital" or "BE" inside
     * "Beyond". Aliases containing '.', '&', '/' are matched as a literal substring instead,
     * since \b doesn't apply cleanly around punctuation.
     */
    private boolean containsToken(String haystack, String alias) {
        if (alias.chars().anyMatch(c -> c == '.' || c == '&' || c == '/')) {
            return haystack.contains(alias);
        }
        return Pattern.compile("\\b" + Pattern.quote(alias) + "\\b").matcher(haystack).find();
    }
}
