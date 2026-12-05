package com.govguide.controller;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.govguide.config.SecurityConfig;
import com.govguide.dto.TaskResponse;
import com.govguide.persistence.FeedbackPersistence;
import com.govguide.persistence.FeedbackRecord;
import com.govguide.persistence.ReviewPersistence;
import com.govguide.persistence.ReviewRecord;
import com.govguide.service.ChecklistTaskService;
import com.govguide.service.ServiceCatalogueService;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest({ReviewController.class, FeedbackController.class})
@Import(SecurityConfig.class)
class ReviewFeedbackPrivacyTest {

    private static final String SERVICE = "PAN_INSTANT_EPAN";

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ReviewPersistence reviews;

    @MockitoBean
    private FeedbackPersistence feedback;

    @MockitoBean
    private ChecklistTaskService taskService;

    @MockitoBean
    private ServiceCatalogueService catalogue;

    @BeforeEach
    void catalogueKnowsOneService() throws Exception {
        when(catalogue.getService(SERVICE)).thenReturn(new ObjectMapper().readTree("{\"serviceCode\":\"" + SERVICE + "\"}"));
        when(catalogue.getService("NO_SUCH_SERVICE")).thenThrow(new NoSuchElementException("Service not found: NO_SUCH_SERVICE"));
    }

    @Test
    void publicReviewListNeverNamesTheReviewerOrTheirChecklist() throws Exception {
        when(reviews.findByService(SERVICE)).thenReturn(List.of(
                new ReviewRecord("review-1", SERVICE, "task-of-alice", "alice", 5, "Clear steps", 1700000000000L)));

        mockMvc.perform(get("/api/v1/reviews/service/pan_instant_epan"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.count").value(1))
                .andExpect(jsonPath("$.data.averageRating").value(5.0))
                .andExpect(jsonPath("$.data.reviews[0].rating").value(5))
                .andExpect(jsonPath("$.data.reviews[0].message").value("Clear steps"))
                .andExpect(content().string(not(containsString("alice"))))
                .andExpect(content().string(not(containsString("task-of-alice"))));
    }

    @Test
    void publicFeedbackListNeverNamesTheSender() throws Exception {
        when(feedback.findByService(SERVICE)).thenReturn(List.of(
                new FeedbackRecord("feedback-1", SERVICE, "alice", "BUG", "Link is broken", 1700000000000L)));

        mockMvc.perform(get("/api/v1/feedback/service/" + SERVICE))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.feedback[0].type").value("BUG"))
                .andExpect(jsonPath("$.data.feedback[0].message").value("Link is broken"))
                .andExpect(content().string(not(containsString("alice"))));
    }

    @Test
    @WithMockUser(username = "bob")
    void aServiceThatIsNotInTheCatalogueIsNotFound() throws Exception {
        mockMvc.perform(get("/api/v1/reviews/service/no_such_service")).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/feedback/service/no_such_service")).andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/feedback").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serviceCode\":\"no_such_service\",\"type\":\"BUG\",\"message\":\"hello\"}"))
                .andExpect(status().isNotFound());
        verify(feedback, never()).save(any());
    }

    @Test
    @WithMockUser(username = "bob")
    void aReviewNeedsTheReviewersOwnFinishedChecklist() throws Exception {
        when(taskService.getTask("task-of-alice", "bob")).thenThrow(new NoSuchElementException("Task not found: task-of-alice"));
        when(taskService.getTask("unfinished", "bob")).thenReturn(task("unfinished", "PREPARING_DOCUMENTS"));
        when(taskService.getTask("finished", "bob")).thenReturn(task("finished", "READY_TO_APPLY"));

        mockMvc.perform(review(SERVICE, "task-of-alice")).andExpect(status().isNotFound());
        mockMvc.perform(review(SERVICE, "unfinished")).andExpect(status().isConflict());
        mockMvc.perform(review("GST_REGISTRATION", "finished")).andExpect(status().isBadRequest());
        verify(reviews, never()).save(any());

        mockMvc.perform(review("pan_instant_epan", "finished")).andExpect(status().isOk());
        ArgumentCaptor<ReviewRecord> saved = ArgumentCaptor.forClass(ReviewRecord.class);
        verify(reviews).save(saved.capture());
        assertEquals(SERVICE, saved.getValue().serviceCode());
        assertEquals("bob", saved.getValue().username());
    }

    @Test
    @WithMockUser(username = "bob")
    void refusesUnknownFeedbackTypesAndOversizeText() throws Exception {
        String tooLong = "x".repeat(2001);
        mockMvc.perform(post("/api/v1/feedback").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serviceCode\":\"" + SERVICE + "\",\"type\":\"ANYTHING\",\"message\":\"hello\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/feedback").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serviceCode\":\"" + SERVICE + "\",\"type\":\"BUG\",\"message\":\"" + tooLong + "\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/feedback").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serviceCode\":\"" + "S".repeat(101) + "\",\"type\":\"BUG\",\"message\":\"hello\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/v1/reviews").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"serviceCode\":\"" + SERVICE + "\",\"taskId\":\"finished\",\"rating\":5,\"message\":\"" + tooLong + "\"}"))
                .andExpect(status().isBadRequest());
        verify(feedback, never()).save(any());
        verify(reviews, never()).save(any());
    }

    private static org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder review(String serviceCode, String taskId) {
        return post("/api/v1/reviews").contentType(MediaType.APPLICATION_JSON)
                .content("{\"serviceCode\":\"" + serviceCode + "\",\"taskId\":\"" + taskId + "\",\"rating\":4,\"message\":\"Helpful\"}");
    }

    private static TaskResponse task(String taskId, String state) {
        return new TaskResponse(taskId, SERVICE, "REVIEW", "LIMITED_ROUTE_CANDIDATE", state, 0, 2, Map.of(), "IN_MEMORY_PROTOTYPE");
    }
}
