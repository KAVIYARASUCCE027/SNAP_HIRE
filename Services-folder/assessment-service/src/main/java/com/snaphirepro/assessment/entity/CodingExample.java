package com.snaphirepro.assessment.entity;

import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** A worked input/output example shown in the problem statement — distinct from TestCase, which
 * drives actual scoring; an example exists purely to explain the problem to the candidate.
 *
 * It needs a no-args constructor: examples arrive inside a coding question's request body
 * (CodingProblemRequest.examples), and Jackson cannot build a class that only has @Builder's
 * package-private all-args constructor, so every coding question with an example failed with a
 * 500. The all-args constructor stays package-private, for the builder only. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor(access = AccessLevel.PACKAGE)
public class CodingExample {
    private String input;
    private String output;
    private String explanation;
}
