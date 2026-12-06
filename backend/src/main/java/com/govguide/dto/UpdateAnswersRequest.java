package com.govguide.dto;

import jakarta.validation.constraints.NotNull;
import java.util.Map;

/** Answers to a checklist's questions, by condition field. A null answer means "not sure" and clears it. */
public record UpdateAnswersRequest(@NotNull Map<String, Object> answers) {
}
