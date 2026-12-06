package com.govguide.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.httpBasic;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.govguide.config.SecurityConfig;
import com.govguide.exception.GlobalExceptionHandler;
import com.govguide.persistence.GovGuideUserManager;
import com.govguide.service.SessionService;
import com.jayway.jsonpath.JsonPath;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(AuthController.class)
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class SessionAuthTest {

    private static final Path DATA_DIR = createDataDir();

    @DynamicPropertySource
    static void dataDir(DynamicPropertyRegistry registry) {
        registry.add("app.data.dir", DATA_DIR::toString);
        registry.add("app.admin.usernames", () -> "carol");
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PasswordEncoder encoder;

    @MockitoBean
    private GovGuideUserManager userManager;

    @BeforeEach
    void accounts() {
        // A fresh copy each time: Spring wipes the password from the object it signs in with.
        when(userManager.loadUserByUsername("alice")).thenAnswer(call ->
                User.withUsername("alice").password(encoder.encode("secret123")).roles("USER").build());
    }

    private String startSession() throws Exception {
        String body = mockMvc.perform(post("/api/v1/auth/session").with(httpBasic("alice", "secret123")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.username").value("alice"))
                .andExpect(jsonPath("$.admin").value(false))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.token");
    }

    @Test
    void passwordBuysATokenThatSignsInLaterRequests() throws Exception {
        String token = startSession();
        mockMvc.perform(get("/api/v1/auth/verify").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.username").value("alice"));
    }

    @Test
    void wrongPasswordGetsNoToken() throws Exception {
        mockMvc.perform(post("/api/v1/auth/session").with(httpBasic("alice", "wrong999")))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void aTokenCannotMintAnotherToken() throws Exception {
        String token = startSession();
        mockMvc.perform(post("/api/v1/auth/session").header("Authorization", "Bearer " + token))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.message").value("Sign in with your password to start a session"));
    }

    @Test
    void signingOutStopsTheToken() throws Exception {
        String token = startSession();
        mockMvc.perform(delete("/api/v1/auth/session").header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/v1/auth/verify").header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void madeUpTokenIsRefused() throws Exception {
        mockMvc.perform(get("/api/v1/auth/verify").header("Authorization", "Bearer not-a-real-session"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void tokenStopsWorkingWhenTheAccountIsRemoved() throws Exception {
        String token = startSession();
        when(userManager.loadUserByUsername("alice")).thenThrow(new UsernameNotFoundException("alice"));
        mockMvc.perform(get("/api/v1/auth/verify").header("Authorization", "Bearer " + token))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void onlyTheTokenHashIsWrittenToDisk() throws Exception {
        String token = startSession();
        String stored = Files.readString(DATA_DIR.resolve("sessions.json"));
        assertThat(stored).doesNotContain(token).contains(SessionService.hash(token));
    }

    private static Path createDataDir() {
        try {
            return Files.createTempDirectory("govguide-sessions-test");
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }
}
