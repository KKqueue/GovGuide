package com.govguide.dto;

import java.time.LocalDate;
import java.util.List;

public record ApplicationTrackingResponse(
        String applicationId,
        String taskId,
        String serviceCode,
        String status,
        LocalDate submissionDate,
        LocalDate appointmentDate,
        LocalDate completionDate,
        String notes,
        String trackingLink,
        String trackingLinkProvenance,
        String persistence,
        String referenceNumber,
        /** The statuses this record may move to next, in journey order; includes the current one. */
        List<String> allowedStatuses) {
}
