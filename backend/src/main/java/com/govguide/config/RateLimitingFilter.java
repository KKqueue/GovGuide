package com.govguide.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.govguide.exception.ApiError;
import com.govguide.service.SessionService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.OffsetDateTime;
import java.util.Base64;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Request limits.
 * <ul>
 *   <li>Signed-in calls are counted per account, so people behind one shared address do not block each other.</li>
 *   <li>Sign-up is counted per client address.</li>
 *   <li>Wrong passwords are counted per account (short lock) and per client address (guessing across accounts).</li>
 * </ul>
 * The client address comes from the header the hosting proxy sets ({@code app.rate-limit.client-ip-header}),
 * or the connection address when that header is not configured or absent. X-Forwarded-For is never trusted.
 */
@Component
public class RateLimitingFilter extends OncePerRequestFilter {

    static final int FAILED_SIGN_INS_PER_MINUTE = 30;
    static final int LOCK_AFTER_FAILURES = 5;
    static final long LOCK_MILLIS = 5 * 60_000L;
    private static final long FAILURE_MEMORY_MILLIS = 15 * 60_000L;
    private static final int MAX_USERNAME_LENGTH = 64;

    private final int accountPerMinute;
    private final int signupPerMinute;
    private final String clientIpHeader;
    private final ObjectMapper objectMapper;

    private final ConcurrentHashMap<String, AtomicInteger> accountRequests = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicInteger> signups = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicInteger> failedSignIns = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Failures> accountFailures = new ConcurrentHashMap<>();

    private record Failures(int count, long lockedUntil, long lastFailure) { }

    public RateLimitingFilter(
            @Value("${app.rate-limit.max-per-minute:300}") int accountPerMinute,
            @Value("${app.rate-limit.signup-per-minute:20}") int signupPerMinute,
            @Value("${app.rate-limit.client-ip-header:}") String clientIpHeader,
            ObjectMapper objectMapper) {
        this.accountPerMinute = accountPerMinute;
        this.signupPerMinute = signupPerMinute;
        this.clientIpHeader = clientIpHeader == null ? "" : clientIpHeader.trim();
        this.objectMapper = objectMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String address = clientAddress(request);
        boolean register = "POST".equalsIgnoreCase(request.getMethod())
                && request.getRequestURI().endsWith("/auth/register");
        if (register && increment(signups, address) > signupPerMinute) {
            reject(request, response, 60, "Too many sign-ups from this network. Try again in a minute.");
            return;
        }

        String authorization = request.getHeader("Authorization");
        if (authorization == null) {
            chain.doFilter(request, response);
            return;
        }

        long now = System.currentTimeMillis();
        AtomicInteger addressFailures = failedSignIns.get(address);
        if (addressFailures != null && addressFailures.get() >= FAILED_SIGN_INS_PER_MINUTE) {
            reject(request, response, 60, "Too many failed sign-in attempts from this network. Try again in a minute.");
            return;
        }
        String account = basicUsername(authorization);
        if (account != null) {
            Failures failures = accountFailures.get(account);
            if (failures != null && failures.lockedUntil() > now) {
                reject(request, response, (failures.lockedUntil() - now + 999) / 1000,
                        "Too many wrong passwords. This account is locked for a few minutes.");
                return;
            }
        }
        String requester = account != null ? account : sessionKey(authorization);
        if (requester != null) {
            int current = increment(accountRequests, requester);
            response.setHeader("X-RateLimit-Limit", String.valueOf(accountPerMinute));
            response.setHeader("X-RateLimit-Remaining", String.valueOf(Math.max(0, accountPerMinute - current)));
            if (current > accountPerMinute) {
                reject(request, response, 60, "Too many requests. Try again in a minute.");
                return;
            }
        }

        chain.doFilter(request, response);

        if (response.getStatus() == HttpStatus.UNAUTHORIZED.value()) {
            increment(failedSignIns, address);
            if (account != null) accountFailures.compute(account, (key, previous) -> afterFailure(previous, now));
        } else if (account != null) {
            accountFailures.remove(account);
        }
    }

    private static Failures afterFailure(Failures previous, long now) {
        int count = previous == null || now - previous.lastFailure() > FAILURE_MEMORY_MILLIS ? 1 : previous.count() + 1;
        return count >= LOCK_AFTER_FAILURES ? new Failures(0, now + LOCK_MILLIS, now) : new Failures(count, 0, now);
    }

    private static int increment(ConcurrentHashMap<String, AtomicInteger> counters, String key) {
        return counters.computeIfAbsent(key, k -> new AtomicInteger()).incrementAndGet();
    }

    private String clientAddress(HttpServletRequest request) {
        if (!clientIpHeader.isEmpty()) {
            String value = request.getHeader(clientIpHeader);
            if (value != null && !value.isBlank()) return value.trim();
        }
        return request.getRemoteAddr();
    }

    /** Lower-cased username from a Basic header, or null when the header is not a usable Basic credential. */
    private static String basicUsername(String authorization) {
        if (!authorization.regionMatches(true, 0, "Basic ", 0, 6)) return null;
        try {
            String decoded = new String(Base64.getDecoder().decode(authorization.substring(6).trim()), StandardCharsets.UTF_8);
            int colon = decoded.indexOf(':');
            if (colon <= 0 || colon > MAX_USERNAME_LENGTH) return null;
            return decoded.substring(0, colon).toLowerCase(Locale.ROOT);
        } catch (IllegalArgumentException malformed) {
            return null;
        }
    }

    /** Counting key for a session token (stored hashed, like the session itself), or null when the header has none. */
    private static String sessionKey(String authorization) {
        if (!authorization.regionMatches(true, 0, "Bearer ", 0, 7)) return null;
        String token = authorization.substring(7).trim();
        return token.isEmpty() || token.length() > 128 ? null : "session:" + SessionService.hash(token);
    }

    private void reject(HttpServletRequest request, HttpServletResponse response, long retryAfterSeconds, String message)
            throws IOException {
        HttpStatus status = HttpStatus.TOO_MANY_REQUESTS;
        response.setStatus(status.value());
        response.setHeader("Retry-After", String.valueOf(retryAfterSeconds));
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getOutputStream(), new ApiError(
                OffsetDateTime.now(), status.value(), status.getReasonPhrase(), message, request.getRequestURI()));
    }

    @Scheduled(fixedRate = 60000)
    public void resetCounts() {
        accountRequests.clear();
        signups.clear();
        failedSignIns.clear();
        long now = System.currentTimeMillis();
        accountFailures.values().removeIf(f -> f.lockedUntil() < now && now - f.lastFailure() > FAILURE_MEMORY_MILLIS);
    }
}
