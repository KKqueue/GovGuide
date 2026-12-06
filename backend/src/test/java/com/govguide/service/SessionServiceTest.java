package com.govguide.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.govguide.persistence.FileSessionStore;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class SessionServiceTest {

    private static final Instant START = Instant.parse("2026-12-01T10:00:00Z");

    @TempDir
    Path dir;

    private SessionService serviceAt(Instant now, Path file) {
        return new SessionService(new FileSessionStore(file), Duration.ofDays(30), Clock.fixed(now, ZoneOffset.UTC));
    }

    @Test
    void sessionLastsThirtyDaysThenExpires() {
        Path file = dir.resolve("sessions.json");
        SessionService.Session session = serviceAt(START, file).create("alice");

        assertThat(session.expiresAt()).isEqualTo(START.plus(Duration.ofDays(30)));
        assertThat(serviceAt(START.plus(Duration.ofDays(29)), file).usernameFor(session.token())).contains("alice");
        assertThat(serviceAt(START.plus(Duration.ofDays(30)), file).usernameFor(session.token())).isEmpty();
    }

    @Test
    void sessionSurvivesARestart() {
        Path file = dir.resolve("sessions.json");
        String token = serviceAt(START, file).create("alice").token();

        // A new store reads the file again, as after the server restarts.
        assertThat(serviceAt(START, file).usernameFor(token)).contains("alice");
    }

    @Test
    void eachSignInGetsItsOwnToken() {
        SessionService service = serviceAt(START, dir.resolve("sessions.json"));
        assertThat(service.create("alice").token()).isNotEqualTo(service.create("alice").token());
    }

    @Test
    void blankOrOversizedTokensAreIgnored() {
        SessionService service = serviceAt(START, dir.resolve("sessions.json"));
        assertThat(service.usernameFor("")).isEmpty();
        assertThat(service.usernameFor(null)).isEmpty();
        assertThat(service.usernameFor("x".repeat(500))).isEmpty();
    }
}
