package com.snaphirepro.assessment.entity;

public enum ProctoringSeverity {
    LOW(2),
    MEDIUM(5),
    HIGH(10);

    /** Contribution of one event of this severity to the session's risk points. */
    private final int riskWeight;

    ProctoringSeverity(int riskWeight) {
        this.riskWeight = riskWeight;
    }

    public int getRiskWeight() {
        return riskWeight;
    }
}
