package com.govguide.controller;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.govguide.config.SecurityConfig;
import com.govguide.exception.GlobalExceptionHandler;
import com.govguide.persistence.GovGuideUserManager;
import com.govguide.service.OfficeDiscoveryService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.MediaType;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest({AuthController.class, OfficeController.class})
@Import({SecurityConfig.class, GlobalExceptionHandler.class})
class ErrorResponsesTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private GovGuideUserManager userManager;

    @MockitoBean
    private OfficeDiscoveryService officeDiscoveryService;

    @Test
    void unsupportedMethodAnswers405WithAllowHeader() throws Exception {
        mockMvc.perform(get("/api/v1/auth/register"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(header().string("Allow", containsString("POST")))
                .andExpect(jsonPath("$.status").value(405));
    }

    @Test
    void wrongContentTypeAnswers415() throws Exception {
        mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.TEXT_PLAIN).content("username=x"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.message").value("Content-Type must be application/json"));
    }

    @Test
    void missingRequiredParameterAnswers400AndNamesIt() throws Exception {
        mockMvc.perform(get("/api/v1/offices"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Missing required parameter: serviceId"));
    }

    @Test
    void validationErrorSaysWhatIsWrong() throws Exception {
        mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"bad name!\",\"password\":\"abcdef12\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("alphanumeric")));
    }

    @Test
    void passwordOver72BytesIsRefusedClearly() throws Exception {
        String thirtyEightCharsButNinetyEightBytes = "क".repeat(30) + "abc12345";
        mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"asha\",\"password\":\"" + thirtyEightCharsButNinetyEightBytes + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("72")));
    }

    @Test
    void losingASimultaneousSignUpAnswers409() throws Exception {
        doThrow(new DuplicateKeyException("duplicate")).when(userManager).createUser(any(UserDetails.class));
        mockMvc.perform(post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\":\"ravi\",\"password\":\"abcdef12\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.message").value("Username already taken"));
    }
}
