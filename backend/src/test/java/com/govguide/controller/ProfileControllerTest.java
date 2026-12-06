package com.govguide.controller;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.govguide.config.SecurityConfig;
import com.govguide.persistence.ProfilePersistence;
import com.govguide.persistence.ProfileRecord;
import com.govguide.service.ProfileService;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@WebMvcTest(ProfileController.class)
@Import({SecurityConfig.class, ProfileService.class})
class ProfileControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private ProfilePersistence persistence;

    private ResultActions putProfile(String json) throws Exception {
        return mockMvc.perform(put("/api/v1/profile").contentType(MediaType.APPLICATION_JSON).content(json));
    }

    @Test
    void onlyASignedInPersonHasAProfile() throws Exception {
        mockMvc.perform(get("/api/v1/profile")).andExpect(status().isUnauthorized());
        putProfile("{\"accountType\":\"INDIVIDUAL\"}").andExpect(status().isUnauthorized());
        mockMvc.perform(delete("/api/v1/profile")).andExpect(status().isUnauthorized());
        verify(persistence, never()).save(anyString(), any());
    }

    @Test
    @WithMockUser(username = "alice")
    void someoneWhoHasNotAnsweredYetIsTreatedAsAnIndividual() throws Exception {
        when(persistence.find("alice")).thenReturn(Optional.empty());

        mockMvc.perform(get("/api/v1/profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answered").value(false))
                .andExpect(jsonPath("$.data.accountType").value("INDIVIDUAL"));
    }

    @Test
    @WithMockUser(username = "alice")
    void anAgencySavesItsOwnDetailsTidiedUp() throws Exception {
        putProfile("""
                {"accountType":"AGENCY","name":"  Priya ","state":"tn","email":" Priya@Example.IN ",
                 "agencyName":"Sri Murugan e-Sevai","agencyKind":"STATE_CENTRE","agencyUpdates":true}""")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.answered").value(true))
                .andExpect(jsonPath("$.data.state").value("TN"))
                .andExpect(jsonPath("$.data.email").value("priya@example.in"))
                .andExpect(jsonPath("$.data.agencyUpdates").value(true));

        verify(persistence).save("alice", new ProfileRecord("AGENCY", "Priya", "TN", "priya@example.in",
                "Sri Murugan e-Sevai", "STATE_CENTRE", true));
    }

    @Test
    @WithMockUser(username = "alice")
    void detailsThatCannotBeRightAreRefusedAndNothingIsSaved() throws Exception {
        putProfile("{\"name\":\"Priya\"}").andExpect(status().isBadRequest());
        putProfile("{\"accountType\":\"COMPANY\"}").andExpect(status().isBadRequest());
        putProfile("{\"accountType\":\"INDIVIDUAL\",\"email\":\"priya@\"}").andExpect(status().isBadRequest());
        putProfile("{\"accountType\":\"INDIVIDUAL\",\"state\":\"Tamil Nadu\"}").andExpect(status().isBadRequest());
        putProfile("{\"accountType\":\"INDIVIDUAL\",\"state\":\"ZZ\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("That is not a state or union territory of India"));
        putProfile("{\"accountType\":\"AGENCY\",\"agencyKind\":\"BANK\"}").andExpect(status().isBadRequest());
        putProfile("{\"accountType\":\"AGENCY\",\"agencyUpdates\":true}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Give an email address to get news about tools for agencies"));
        putProfile("{\"accountType\":\"INDIVIDUAL\",\"name\":\"" + "x".repeat(81) + "\"}").andExpect(status().isBadRequest());

        verify(persistence, never()).save(anyString(), any());
    }

    @Test
    @WithMockUser(username = "alice")
    void aPersonCanHaveUsForgetEverythingTheyToldUs() throws Exception {
        mockMvc.perform(delete("/api/v1/profile")).andExpect(status().isNoContent());
        verify(persistence).delete("alice");
    }
}
