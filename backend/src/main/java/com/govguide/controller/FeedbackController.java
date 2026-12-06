package com.govguide.controller;

import com.govguide.dto.ApiResponse;
import com.govguide.persistence.FeedbackPersistence;
import com.govguide.persistence.FeedbackRecord;
import com.govguide.service.ServiceCatalogueService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/feedback")
public class FeedbackController {

    private final FeedbackPersistence persistence;
    private final ServiceCatalogueService catalogueService;

    public FeedbackController(FeedbackPersistence persistence, ServiceCatalogueService catalogueService) {
        this.persistence = persistence;
        this.catalogueService = catalogueService;
    }

    public record FeedbackRequest(
            @NotBlank @Size(max = 100) String serviceCode,
            @NotBlank @Pattern(regexp = "BUG|INCORRECT_INFO|MISSING_INFO|SUGGESTION|OTHER") String type,
            @NotBlank @Size(max = 2000) String message) {}

    /** What anyone may read of a piece of feedback: never who sent it. */
    public record PublicFeedback(String type, String message, long timestamp) {}

    @PostMapping
    public ApiResponse<Map<String, Object>> submit(Authentication auth, @Valid @RequestBody FeedbackRequest request) {
        FeedbackRecord record = new FeedbackRecord(
                UUID.randomUUID().toString(),
                knownServiceCode(request.serviceCode()),
                auth.getName(),
                request.type(),
                request.message(),
                System.currentTimeMillis());
        persistence.save(record);
        return ApiResponse.ok(Map.of("id", record.id(), "submitted", true));
    }

    @GetMapping("/service/{serviceCode}")
    public ApiResponse<Object> byService(@PathVariable String serviceCode) {
        List<PublicFeedback> list = persistence.findByService(knownServiceCode(serviceCode)).stream()
                .map(feedback -> new PublicFeedback(feedback.type(), feedback.message(), feedback.timestamp()))
                .toList();
        return ApiResponse.ok(Map.of("feedback", list, "count", list.size()));
    }

    /** Answers "not found" for a service that is not in the catalogue. */
    private String knownServiceCode(String serviceCode) {
        return catalogueService.getService(serviceCode.toUpperCase()).path("serviceCode").asText();
    }
}
