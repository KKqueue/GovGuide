package com.govguide.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.govguide.config.AdminAccountSetup.Outcome;
import com.govguide.persistence.FileBackedUserDetailsManager;
import com.govguide.persistence.FileSessionStore;
import com.govguide.service.SessionService;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

/** The owner's admin account comes from the server settings; the password is never in the code. */
class AdminAccountSetupTest {

    @TempDir
    Path dir;

    private final PasswordEncoder encoder = new BCryptPasswordEncoder(4);
    private FileBackedUserDetailsManager users;
    private SessionService sessions;

    @BeforeEach
    void emptyServer() {
        users = new FileBackedUserDetailsManager(dir.resolve("users.json"), List.of());
        sessions = new SessionService(new FileSessionStore(dir.resolve("sessions.json")), Duration.ofDays(30), Clock.systemUTC());
    }

    private Outcome start(String username, String password) {
        return new AdminAccountSetup(users, encoder, sessions, username, password).setUp();
    }

    private boolean signsInWith(String username, String password) {
        return encoder.matches(password, users.loadUserByUsername(username).getPassword());
    }

    @Test
    void withoutTheSettingsNoAccountIsMade() {
        assertThat(start("", "")).isEqualTo(Outcome.NOT_CONFIGURED);
        assertThat(users.getUserCount()).isZero();
    }

    @Test
    void theAccountIsMadeOnceFromTheSettings() {
        assertThat(start(" Owner.Admin ", "first-try-42")).isEqualTo(Outcome.CREATED);
        assertThat(signsInWith("owner.admin", "first-try-42")).isTrue();

        assertThat(start("owner.admin", "first-try-42")).isEqualTo(Outcome.UNCHANGED);
        assertThat(users.getUserCount()).isEqualTo(1);
    }

    @Test
    void aNewPasswordInTheSettingsReplacesTheOldOneAndSignsOutEverywhere() {
        start("owner", "first-try-42");
        String token = sessions.create("owner").token();

        assertThat(start("owner", "second-try-43")).isEqualTo(Outcome.PASSWORD_CHANGED);

        assertThat(signsInWith("owner", "second-try-43")).isTrue();
        assertThat(signsInWith("owner", "first-try-42")).isFalse();
        assertThat(sessions.usernameFor(token)).isEmpty();
    }

    @Test
    void someoneWhoTookTheNameEarlierLosesItAndOtherPeopleStaySignedIn() {
        users.createUser(User.withUsername("owner").password(encoder.encode("took-it-99")).roles("USER").build());
        String theirs = sessions.create("owner").token();
        String someoneElse = sessions.create("someone").token();

        assertThat(start("owner", "real-owner-77")).isEqualTo(Outcome.PASSWORD_CHANGED);

        assertThat(signsInWith("owner", "took-it-99")).isFalse();
        assertThat(sessions.usernameFor(theirs)).isEmpty();
        assertThat(sessions.usernameFor(someoneElse)).contains("someone");
    }

    @Test
    void aPasswordSignUpWouldRefuseMakesNoAccount() {
        assertThat(start("owner", "")).isEqualTo(Outcome.REFUSED);
        assertThat(start("owner", "short1")).isEqualTo(Outcome.REFUSED);
        assertThat(start("owner", "only-letters")).isEqualTo(Outcome.REFUSED);
        assertThat(start("owner", "12345678")).isEqualTo(Outcome.REFUSED);
        assertThat(start("not allowed", "fine-pass-12")).isEqualTo(Outcome.REFUSED);
        assertThat(users.userExists("owner")).isFalse();
    }
}
