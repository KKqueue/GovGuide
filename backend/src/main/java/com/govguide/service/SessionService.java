package com.govguide.service;

import com.govguide.persistence.SessionStore;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;

/**
 * Sign-in sessions: the browser trades the password once for a random token and keeps only the token.
 * Tokens are 32 random bytes; the store keeps their SHA-256 hash, so a leaked store cannot be used to sign in.
 */
public class SessionService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int MAX_TOKEN_LENGTH = 128;

    private final SessionStore store;
    private final Duration lifetime;
    private final Clock clock;

    public record Session(String token, String username, Instant expiresAt) { }

    public SessionService(SessionStore store, Duration lifetime, Clock clock) {
        this.store = store;
        this.lifetime = lifetime;
        this.clock = clock;
    }

    public Session create(String username) {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        Instant expiresAt = clock.instant().plus(lifetime);
        store.deleteExpired(clock.millis());
        store.save(hash(token), username, expiresAt.toEpochMilli());
        return new Session(token, username, expiresAt);
    }

    public Optional<String> usernameFor(String token) {
        if (!usable(token)) return Optional.empty();
        return store.findUsername(hash(token), clock.millis());
    }

    public void revoke(String token) {
        if (usable(token)) store.delete(hash(token));
    }

    /** Signs one account out everywhere: every token it holds stops working. */
    public void revokeAll(String username) {
        store.deleteForUser(username);
    }

    private static boolean usable(String token) {
        return token != null && !token.isBlank() && token.length() <= MAX_TOKEN_LENGTH;
    }

    public static String hash(String token) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest);
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 is always available", impossible);
        }
    }
}
