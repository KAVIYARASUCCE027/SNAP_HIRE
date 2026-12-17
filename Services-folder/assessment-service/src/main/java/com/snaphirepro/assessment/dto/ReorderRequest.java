package com.snaphirepro.assessment.dto;

import jakarta.validation.constraints.NotEmpty;
import lombok.Data;

import java.util.List;

/** Generic reorder payload — the full, exact set of ids in their new desired order. Reused for
 * both "randomize question order" tooling on the frontend and manual drag-and-drop reordering;
 * the service validates the id set is exactly the same as what already exists (no id dropped,
 * none invented) before applying it. */
@Data
public class ReorderRequest {
    @NotEmpty
    private List<String> orderedIds;
}
