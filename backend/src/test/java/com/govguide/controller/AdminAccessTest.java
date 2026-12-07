package com.govguide.controller;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.govguide.config.SecurityConfig;
import com.govguide.persistence.FeedbackPersistence;
import com.govguide.persistence.GovGuideUserManager;
import com.govguide.persistence.ProfilePersistence;
import com.govguide.persistence.ProfileRecord;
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
@TestPropertySource(properties = {"app.admin.usernames= Alice ,carol", "app.admin.username= Dana "})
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

    @MockitoBean
    private ProfilePersistence profilePersistence;

    @Test
    @WithMockUser(username = "alice")
    void statsCountIndividualsAgenciesAndTheirStatesButNameNobody() throws Exception {
        org.mockito.Mockito.when(userManager.getUserCount()).thenReturn(5L);
        org.mockito.Mockito.when(profilePersistence.findAll()).thenReturn(List.of(
                new ProfileRecord("INDIVIDUAL", "Priya", "TN", null, null, null, false),
                new ProfileRecord("INDIVIDUAL", null, "KA", null, null, null, false),
                new ProfileRecord("AGENCY", null, "TN", "desk@example.in", "Ravi Cyber Point", "CYBER_CAFE", true)));

        mockMvc.perform(get("/api/v1/admin/stats"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.accounts.individuals").value(2))
                .andExpect(jsonPath("$.data.accounts.agencies").value(1))
                .andExpect(jsonPath("$.data.accounts.notAnswered").value(2))
                .andExpect(jsonPath("$.data.accounts.agenciesWantingNews").value(1))
                .andExpect(jsonPath("$.data.accounts.byState[0].state").value("TN"))
                .andExpect(jsonPath("$.data.accounts.byState[0].count").value(2))
                .andExpect(jsonPath("$.data.accounts.byState[1].state").value("KA"))
                .andExpect(jsonPath("$..email").doesNotExist())
                .andExpect(jsonPath("$..name").doesNotExist());
    }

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

    @Test
    @WithMockUser(username = "dana")
    void theOwnerAccountFromTheServerSettingsIsAnAdmin() throws Exception {
        mockMvc.perform(get("/api/v1/auth/verify"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(true));
    }

    @Test
    void nobodyCanSignUpUnderTheOwnersName() throws Exception {
        for (String name : List.of("dana", "DANA", "Dana")) {
            mockMvc.perform(post("/api/v1/auth/register").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                            .content("{\"username\":\"" + name + "\",\"password\":\"test-pass-12\"}"))
                    .andExpect(status().isConflict());
        }
        org.mockito.Mockito.verify(userManager, org.mockito.Mockito.never()).createUser(org.mockito.ArgumentMatchers.any());
    }

    @Test
    void aNameInTheAdminListStillSignsUpItself() throws Exception {
        // The earlier way to make an admin: the person signs up, then the owner adds the name to the list.
        mockMvc.perform(post("/api/v1/auth/register").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"carol\",\"password\":\"test-pass-12\"}"))
                .andExpect(status().isOk());
        org.mockito.Mockito.verify(userManager).createUser(org.mockito.ArgumentMatchers.any());
    }
}
