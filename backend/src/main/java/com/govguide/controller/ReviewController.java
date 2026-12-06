package com.govguide.controller;

import com.govguide.dto.ApiResponse;
import com.govguide.dto.TaskResponse;
import com.govguide.persistence.ReviewPersistence;
import com.govguide.persistence.ReviewRecord;
import com.govguide.service.ChecklistTaskService;
import com.govguide.service.ServiceCatalogueService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/reviews")
public class ReviewController {

    private final ReviewPersistence persistence;
    private final ChecklistTaskService taskService;
    private final ServiceCatalogueService catalogueService;

    public ReviewController(ReviewPersistence persistence, ChecklistTaskService taskService,
            ServiceCatalogueService catalogueService) {
        this.persistence = persistence;
        this.taskService = taskService;
        this.catalogueService = catalogueService;
    }

    public record ReviewRequest(
            @NotBlank @Size(max = 100) String serviceCode,
            @NotBlank @Size(max = 64) String taskId,
            @Min(1) @Max(5) int rating,
            @NotBlank @Size(max = 2000) String message) {}

    /** What anyone may read of a review: never who wrote it or which checklist it came from. */
    public record PublicReview(int rating, String message, long timestamp) {}

    @PostMapping
    public ApiResponse<Map<String, Object>> submit(Authentication auth, @Valid @RequestBody ReviewRequest request) {
        // A review belongs to the reviewer's own finished checklist; anyone else's reads as "not found".
        TaskResponse task = taskService.getTask(request.taskId(), auth.getName());
        if (!task.serviceCode().equalsIgnoreCase(request.serviceCode())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The review does not match the checklist's service");
        }
        if (!"READY_TO_APPLY".equals(task.state())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Finish the checklist before reviewing it");
        }
        if (persistence.hasReview(request.taskId(), auth.getName())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Review already submitted for this task");
        }
        ReviewRecord record = new ReviewRecord(
                UUID.randomUUID().toString(),
                task.serviceCode(),
                request.taskId(),
                auth.getName(),
                request.rating(),
                request.message(),
                System.currentTimeMillis());
        persistence.save(record);
        return ApiResponse.ok(Map.of("id", record.id(), "submitted", true));
    }

    @GetMapping("/service/{serviceCode}")
    public ApiResponse<Object> byService(@PathVariable String serviceCode) {
        String code = catalogueService.getService(serviceCode.toUpperCase()).path("serviceCode").asText();
        List<PublicReview> list = persistence.findByService(code).stream()
                .map(review -> new PublicReview(review.rating(), review.message(), review.timestamp()))
                .toList();
        double avg = list.stream().mapToInt(PublicReview::rating).average().orElse(0);
        return ApiResponse.ok(Map.of("reviews", list, "count", list.size(), "averageRating", Math.round(avg * 10) / 10.0));
    }

    @GetMapping("/check/{taskId}")
    public ApiResponse<Map<String, Boolean>> check(@PathVariable String taskId, Authentication auth) {
        return ApiResponse.ok(Map.of("reviewed", persistence.hasReview(taskId, auth.getName())));
    }
}
