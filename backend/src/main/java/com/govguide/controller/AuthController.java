package com.govguide.controller;

import com.govguide.config.AdminUsers;
import com.govguide.dto.RegisterRequest;
import com.govguide.service.SessionService;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import com.govguide.persistence.GovGuideUserManager;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final GovGuideUserManager userDetailsManager;
    private final PasswordEncoder passwordEncoder;
    private final AdminUsers adminUsers;
    private final SessionService sessionService;

    public AuthController(GovGuideUserManager userDetailsManager, PasswordEncoder passwordEncoder, AdminUsers adminUsers,
            SessionService sessionService) {
        this.userDetailsManager = userDetailsManager;
        this.passwordEncoder = passwordEncoder;
        this.adminUsers = adminUsers;
        this.sessionService = sessionService;
    }

    @GetMapping("/verify")
    public Map<String, Object> verify(Principal principal) {
        return Map.of("authenticated", true, "username", principal.getName(),
                "admin", adminUsers.contains(principal.getName()));
    }

    /** Trades the password for a session token, so the browser keeps the token instead of the password. */
    @PostMapping("/session")
    @ResponseStatus(HttpStatus.CREATED)
    public Map<String, Object> startSession(Principal principal,
            @RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        // A token may not mint more tokens: a stolen one must not be able to outlive its 30 days.
        if (authorization == null || !authorization.regionMatches(true, 0, "Basic ", 0, 6)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Sign in with your password to start a session");
        }
        SessionService.Session session = sessionService.create(principal.getName());
        return Map.of("token", session.token(), "username", session.username(),
                "admin", adminUsers.contains(session.username()), "expiresAt", session.expiresAt().toString());
    }

    /** Signs this browser out: the token it sent stops working. Other browsers stay signed in. */
    @DeleteMapping("/session")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void endSession(@RequestHeader(value = HttpHeaders.AUTHORIZATION, required = false) String authorization) {
        if (authorization != null && authorization.regionMatches(true, 0, "Bearer ", 0, 7)) {
            sessionService.revoke(authorization.substring(7).trim());
        }
    }

    @PostMapping("/register")
    public Map<String, Object> register(@Valid @RequestBody RegisterRequest body) {
        String password = body.password();
        if (!password.matches(".*[a-zA-Z].*") || !password.matches(".*[0-9].*")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Password must contain at least one letter and one number");
        }
        // bcrypt only accepts 72 bytes; letters outside English take 2-3 bytes each.
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Password is too long. Use at most 72 characters (fewer if it has non-English letters)");
        }
        String username = body.username().trim().toLowerCase();
        // An admin name is never handed out here, so no one can sign up first and become admin.
        if (adminUsers.contains(username) || userDetailsManager.userExists(username)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Username already taken");
        }
        UserDetails user = User.withUsername(username)
                .password(passwordEncoder.encode(password))
                .roles("USER")
                .build();
        try {
            userDetailsManager.createUser(user);
        } catch (IllegalArgumentException | DuplicateKeyException lostRace) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Username already taken");
        }
        return Map.of("registered", true, "username", username);
    }
}
