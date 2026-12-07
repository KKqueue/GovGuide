package com.govguide.config;

import com.govguide.persistence.GovGuideUserManager;
import com.govguide.service.SessionService;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;

/**
 * The owner's admin account, made at startup from two server settings: APP_ADMIN_USERNAME and APP_ADMIN_PASSWORD.
 * The password lives only in the host's settings, never in the code (the repository is public). The settings are
 * the source of truth: change the password there and, at the next start, the account follows and its earlier
 * sign-ins end. That is also the way back in after a forgotten password.
 */
@Component
public class AdminAccountSetup implements ApplicationRunner {

    enum Outcome { NOT_CONFIGURED, REFUSED, CREATED, PASSWORD_CHANGED, UNCHANGED }

    private static final Logger log = LoggerFactory.getLogger(AdminAccountSetup.class);

    private final GovGuideUserManager users;
    private final PasswordEncoder encoder;
    private final SessionService sessions;
    private final String username;
    private final String password;

    public AdminAccountSetup(GovGuideUserManager users, PasswordEncoder encoder, SessionService sessions,
            @Value("${app.admin.username:}") String username, @Value("${app.admin.password:}") String password) {
        this.users = users;
        this.encoder = encoder;
        this.sessions = sessions;
        this.username = username == null ? "" : username.trim().toLowerCase(Locale.ROOT);
        this.password = password == null ? "" : password;
    }

    @Override
    public void run(ApplicationArguments args) {
        // A problem here must not keep the site from starting.
        try {
            setUp();
        } catch (RuntimeException e) {
            log.error("Admin account '{}' could not be set up: {}", username, e.getMessage());
        }
    }

    Outcome setUp() {
        if (username.isEmpty()) return Outcome.NOT_CONFIGURED;
        String problem = problem();
        if (problem != null) {
            // The password itself is never written to the log.
            log.warn("Admin account '{}' not set up: {}", username, problem);
            return Outcome.REFUSED;
        }
        if (!users.userExists(username)) {
            users.createUser(User.withUsername(username).password(encoder.encode(password)).roles("USER").build());
            log.info("Admin account '{}' created from the server settings", username);
            return Outcome.CREATED;
        }
        if (encoder.matches(password, users.loadUserByUsername(username).getPassword())) return Outcome.UNCHANGED;
        users.setPassword(username, encoder.encode(password));
        sessions.revokeAll(username);
        log.info("Admin account '{}': password set from the server settings; earlier sign-ins ended", username);
        return Outcome.PASSWORD_CHANGED;
    }

    /** The same rules as sign-up, so the owner can always sign in with it. */
    private String problem() {
        if (!username.matches("[a-z0-9._-]{1,64}")) {
            return "APP_ADMIN_USERNAME may use only letters, digits, dots, hyphens and underscores (at most 64)";
        }
        if (password.isBlank()) return "APP_ADMIN_PASSWORD is not set";
        if (password.length() < 8 || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            return "APP_ADMIN_PASSWORD must be 8 to 72 characters";
        }
        if (!password.matches(".*[a-zA-Z].*") || !password.matches(".*[0-9].*")) {
            return "APP_ADMIN_PASSWORD needs at least one letter and one number";
        }
        return null;
    }
}
