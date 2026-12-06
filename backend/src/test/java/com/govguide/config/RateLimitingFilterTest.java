package com.govguide.config;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.FilterChain;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class RateLimitingFilterTest {

    private final ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
    private final AtomicInteger reachedApp = new AtomicInteger();

    private RateLimitingFilter filter(int perAccount, int signups, String header) {
        return new RateLimitingFilter(perAccount, signups, header, mapper);
    }

    /** Sends one request; {@code appStatus} is what the application would answer if the filter lets it through. */
    private MockHttpServletResponse send(RateLimitingFilter filter, MockHttpServletRequest request, int appStatus) throws Exception {
        MockHttpServletResponse response = new MockHttpServletResponse();
        FilterChain chain = (req, res) -> {
            reachedApp.incrementAndGet();
            ((MockHttpServletResponse) res).setStatus(appStatus);
        };
        filter.doFilter(request, response, chain);
        return response;
    }

    private static MockHttpServletRequest signedIn(String username, String address) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/tasks/task-1");
        request.setRemoteAddr(address);
        request.addHeader("Authorization", "Basic " + Base64.getEncoder()
                .encodeToString((username + ":secret1234").getBytes(StandardCharsets.UTF_8)));
        return request;
    }

    private static MockHttpServletRequest signUp(String address) {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/v1/auth/register");
        request.setRemoteAddr(address);
        return request;
    }

    @Test
    void countsSignedInCallsPerAccountNotPerAddress() throws Exception {
        RateLimitingFilter filter = filter(3, 20, "");
        for (int i = 0; i < 3; i++) assertEquals(200, send(filter, signedIn("alice", "10.0.0.1"), 200).getStatus());

        MockHttpServletResponse blocked = send(filter, signedIn("Alice", "10.0.0.1"), 200);
        assertEquals(429, blocked.getStatus());
        assertEquals("60", blocked.getHeader("Retry-After"));
        assertEquals(429, mapper.readTree(blocked.getContentAsString()).path("status").asInt());
        assertNotNull(mapper.readTree(blocked.getContentAsString()).path("message").asText(null));

        // Another person behind the same address is not affected.
        assertEquals(200, send(filter, signedIn("bob", "10.0.0.1"), 200).getStatus());
    }

    @Test
    void publicRequestsAreNeverCounted() throws Exception {
        RateLimitingFilter filter = filter(1, 1, "");
        for (int i = 0; i < 50; i++) {
            MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/services");
            assertEquals(200, send(filter, request, 200).getStatus());
        }
    }

    @Test
    void signUpIsLimitedPerAddressAndIgnoresForgedForwardedHeader() throws Exception {
        RateLimitingFilter filter = filter(300, 2, "");
        assertEquals(200, send(filter, signUp("10.0.0.1"), 200).getStatus());
        assertEquals(200, send(filter, signUp("10.0.0.1"), 200).getStatus());

        MockHttpServletRequest forged = signUp("10.0.0.1");
        forged.addHeader("X-Forwarded-For", "203.0.113.77");
        assertEquals(429, send(filter, forged, 200).getStatus());

        assertEquals(200, send(filter, signUp("10.0.0.2"), 200).getStatus());
    }

    @Test
    void usesTheConfiguredProxyHeaderAsClientAddress() throws Exception {
        RateLimitingFilter filter = filter(300, 1, "CF-Connecting-IP");
        MockHttpServletRequest first = signUp("10.0.0.1");
        first.addHeader("CF-Connecting-IP", "198.51.100.1");
        MockHttpServletRequest second = signUp("10.0.0.1");
        second.addHeader("CF-Connecting-IP", "198.51.100.2");
        MockHttpServletRequest firstAgain = signUp("10.0.0.1");
        firstAgain.addHeader("CF-Connecting-IP", "198.51.100.1");

        assertEquals(200, send(filter, first, 200).getStatus());
        assertEquals(200, send(filter, second, 200).getStatus());
        assertEquals(429, send(filter, firstAgain, 200).getStatus());
    }

    @Test
    void locksAccountAfterRepeatedWrongPasswordsWithoutReachingTheApp() throws Exception {
        RateLimitingFilter filter = filter(300, 20, "");
        for (int i = 0; i < RateLimitingFilter.LOCK_AFTER_FAILURES; i++) {
            assertEquals(401, send(filter, signedIn("alice", "10.0.0." + i), 401).getStatus());
        }
        int before = reachedApp.get();

        MockHttpServletResponse locked = send(filter, signedIn("alice", "10.0.0.99"), 200);
        assertEquals(429, locked.getStatus());
        assertTrue(Long.parseLong(locked.getHeader("Retry-After")) > 60);
        assertEquals(before, reachedApp.get());

        // Other accounts are untouched.
        assertEquals(200, send(filter, signedIn("bob", "10.0.0.99"), 200).getStatus());
    }

    @Test
    void successfulSignInClearsEarlierWrongPasswords() throws Exception {
        RateLimitingFilter filter = filter(300, 20, "");
        for (int i = 0; i < RateLimitingFilter.LOCK_AFTER_FAILURES - 1; i++) send(filter, signedIn("alice", "10.0.0.1"), 401);
        assertEquals(200, send(filter, signedIn("alice", "10.0.0.1"), 200).getStatus());
        for (int i = 0; i < RateLimitingFilter.LOCK_AFTER_FAILURES - 1; i++) send(filter, signedIn("alice", "10.0.0.1"), 401);

        assertEquals(200, send(filter, signedIn("alice", "10.0.0.1"), 200).getStatus());
    }

    @Test
    void blocksPasswordGuessingAcrossManyAccountsFromOneAddress() throws Exception {
        RateLimitingFilter filter = filter(300, 20, "");
        for (int i = 0; i < RateLimitingFilter.FAILED_SIGN_INS_PER_MINUTE; i++) {
            assertEquals(401, send(filter, signedIn("user" + i, "10.0.0.1"), 401).getStatus());
        }
        int before = reachedApp.get();

        assertEquals(429, send(filter, signedIn("someone-else", "10.0.0.1"), 200).getStatus());
        assertEquals(before, reachedApp.get());
        assertEquals(200, send(filter, signedIn("someone-else", "10.0.0.2"), 200).getStatus());

        filter.resetCounts();
        assertEquals(200, send(filter, signedIn("someone-else", "10.0.0.1"), 200).getStatus());
    }
}
