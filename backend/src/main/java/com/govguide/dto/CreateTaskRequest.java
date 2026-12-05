package com.govguide.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

public record CreateTaskRequest(@NotBlank @Size(max = 100) String serviceCode, Map<String, Object> context) {
    public CreateTaskRequest {
        // Copied as sent (empty values included) so the checklist rules can refuse it with a clear message.
        context = context == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(context));
    }
}
