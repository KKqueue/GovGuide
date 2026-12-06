package com.govguide.controller;

import com.govguide.dto.ApiResponse;
import com.govguide.persistence.FeedbackPersistence;
import com.govguide.persistence.FeedbackRecord;
import com.govguide.persistence.GovGuideUserManager;
import com.govguide.persistence.ProfilePersistence;
import com.govguide.persistence.ProfileRecord;
import com.govguide.persistence.ReviewPersistence;
import com.govguide.persistence.ReviewRecord;
import com.govguide.persistence.TaskPersistence;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final GovGuideUserManager userManager;
    private final TaskPersistence taskPersistence;
    private final FeedbackPersistence feedbackPersistence;
    private final ReviewPersistence reviewPersistence;
    private final ProfilePersistence profilePersistence;

    public AdminController(GovGuideUserManager userManager,
                           TaskPersistence taskPersistence,
                           FeedbackPersistence feedbackPersistence,
                           ReviewPersistence reviewPersistence,
                           ProfilePersistence profilePersistence) {
        this.userManager = userManager;
        this.taskPersistence = taskPersistence;
        this.feedbackPersistence = feedbackPersistence;
        this.reviewPersistence = reviewPersistence;
        this.profilePersistence = profilePersistence;
    }

    @GetMapping("/stats")
    public ApiResponse<Map<String, Object>> stats() {
        var tasks = taskPersistence.findAllRecords();
        var feedback = feedbackPersistence.findAll();
        var reviews = reviewPersistence.findAll();

        long totalUsers = userManager.getUserCount();
        long totalTasks = tasks.size();
        long completedTasks = tasks.stream().filter(t -> "READY_TO_APPLY".equals(t.status())).count();
        double avgRating = reviews.stream().mapToInt(ReviewRecord::rating).average().orElse(0);

        Map<String, Long> serviceUsage = tasks.stream()
                .collect(Collectors.groupingBy(t -> t.serviceCode(), Collectors.counting()));
        List<Map<String, Object>> topServices = serviceUsage.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .limit(20)
                .map(e -> Map.<String, Object>of("serviceCode", e.getKey(), "taskCount", e.getValue()))
                .toList();

        Map<String, Long> feedbackByType = feedback.stream()
                .collect(Collectors.groupingBy(FeedbackRecord::type, Collectors.counting()));

        Map<String, Long> feedbackByService = feedback.stream()
                .collect(Collectors.groupingBy(FeedbackRecord::serviceCode, Collectors.counting()));
        List<Map<String, Object>> topFeedbackServices = feedbackByService.entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed())
                .limit(10)
                .map(e -> Map.<String, Object>of("serviceCode", e.getKey(), "feedbackCount", e.getValue()))
                .toList();

        Map<String, Long> dailyTasks = tasks.stream()
                .collect(Collectors.groupingBy(t -> {
                    long ts = t.revision();
                    if (ts < 1_000_000_000_000L) return "unknown";
                    return LocalDate.ofInstant(Instant.ofEpochMilli(ts), ZoneId.systemDefault()).toString();
                }, Collectors.counting()));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("totalUsers", totalUsers);
        result.put("totalTasks", totalTasks);
        result.put("completedTasks", completedTasks);
        result.put("totalFeedback", feedback.size());
        result.put("totalReviews", reviews.size());
        result.put("averageRating", Math.round(avgRating * 10) / 10.0);
        result.put("topServices", topServices);
        result.put("feedbackByType", feedbackByType);
        result.put("topFeedbackServices", topFeedbackServices);
        result.put("accounts", accounts(totalUsers));

        return ApiResponse.ok(result);
    }

    /** Who signs up (people or agencies) and from which states: counts only, never who. */
    private Map<String, Object> accounts(long totalUsers) {
        var profiles = profilePersistence.findAll();
        long agencies = profiles.stream().filter(p -> "AGENCY".equals(p.accountType())).count();
        List<Map<String, Object>> byState = profiles.stream()
                .filter(p -> p.state() != null)
                .collect(Collectors.groupingBy(ProfileRecord::state, Collectors.counting()))
                .entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .map(e -> Map.<String, Object>of("state", e.getKey(), "count", e.getValue()))
                .toList();
        Map<String, Object> accounts = new LinkedHashMap<>();
        accounts.put("individuals", profiles.size() - agencies);
        accounts.put("agencies", agencies);
        accounts.put("notAnswered", Math.max(0, totalUsers - profiles.size()));
        accounts.put("agenciesWantingNews", profiles.stream().filter(ProfileRecord::agencyUpdates).count());
        accounts.put("byState", byState);
        return accounts;
    }

    @GetMapping("/users")
    public ApiResponse<Object> users() {
        return ApiResponse.ok(Map.of("users", userManager.getAllUsernames(), "total", userManager.getUserCount()));
    }

    @GetMapping("/feedback")
    public ApiResponse<Object> feedback() {
        var all = feedbackPersistence.findAll();
        var sorted = all.stream()
                .sorted(Comparator.comparingLong(FeedbackRecord::timestamp).reversed())
                .toList();
        return ApiResponse.ok(Map.of("feedback", sorted, "total", sorted.size()));
    }

    @GetMapping("/reviews")
    public ApiResponse<Object> reviews() {
        var all = reviewPersistence.findAll();
        var sorted = all.stream()
                .sorted(Comparator.comparingLong(ReviewRecord::timestamp).reversed())
                .toList();
        double avg = all.stream().mapToInt(ReviewRecord::rating).average().orElse(0);
        Map<Integer, Long> distribution = all.stream()
                .collect(Collectors.groupingBy(ReviewRecord::rating, Collectors.counting()));
        return ApiResponse.ok(Map.of("reviews", sorted, "total", sorted.size(),
                "averageRating", Math.round(avg * 10) / 10.0, "distribution", distribution));
    }
}
