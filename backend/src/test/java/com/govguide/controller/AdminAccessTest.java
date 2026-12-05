package com.govguide.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.govguide.config.SecurityConfig;
import com.govguide.persistence.FeedbackPersistence;
import com.govguide.persistence.GovGuideUserManager;
import com.govguide.persistence.ReviewPersistence;
import com.govguide.persistence.TaskPersistence;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest({AdminController.class, AuthController.class})
@Import(SecurityConfig.class)
@TestPropertySource(properties = "app.admin.usernames= Alice ,carol")
class AdminAccessTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private GovGuideUserManager userManager;

    @MockitoBean
    private TaskPersistence taskPersistence;

    @MockitoBean
    private FeedbackPersistence feedbackPersistence;

    @MockitoBean
    private ReviewPersistence reviewPersistence;

    @Test
    void anonymousCallerGets401() throws Exception {
        mockMvc.perform(get("/api/v1/admin/users")).andExpect(status().isUnauthorized());
        mockMvc.perform(post("/api/v1/services/_reload")).andExpect(status().isUnauthorized());
    }

    @Test
    @WithMockUser(username = "bob")
    void ordinaryUserGets403OnAdminAndReload() throws Exception {
        mockMvc.perform(get("/api/v1/admin/users"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Access denied"));
        mockMvc.perform(get("/api/v1/admin/stats")).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/v1/services/_reload")).andExpect(status().isForbidden());
    }

    @Test
    @WithMockUser(username = "alice")
    void configuredAdminCanReadAdminData() throws Exception {
        org.mockito.Mockito.when(userManager.getAllUsernames()).thenReturn(List.of("alice", "bob"));
        org.mockito.Mockito.when(userManager.getUserCount()).thenReturn(2L);

        mockMvc.perform(get("/api/v1/admin/users"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.total").value(2));
    }

    @Test
    @WithMockUser(username = "bob")
    void verifyTellsOrdinaryUserTheyAreNotAdmin() throws Exception {
        mockMvc.perform(get("/api/v1/auth/verify"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(false));
    }

    @Test
    @WithMockUser(username = "carol")
    void verifyTellsAdminTheyAreAdmin() throws Exception {
        mockMvc.perform(get("/api/v1/auth/verify"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(true));
    }
}
