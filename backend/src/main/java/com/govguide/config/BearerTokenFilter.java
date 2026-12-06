package com.govguide.config;

import com.govguide.service.SessionService;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Optional;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Signs the request in from an {@code Authorization: Bearer <token>} session token.
 * An unknown, expired or revoked token leaves the request signed out, so protected addresses answer 401.
 * Not a bean on purpose: it runs only inside the security chain, never as a second servlet filter.
 */
public class BearerTokenFilter extends OncePerRequestFilter {

    private final SessionService sessions;
    private final UserDetailsService users;

    public BearerTokenFilter(SessionService sessions, UserDetailsService users) {
        this.sessions = sessions;
        this.users = users;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.regionMatches(true, 0, "Bearer ", 0, 7)
                && SecurityContextHolder.getContext().getAuthentication() == null) {
            sessions.usernameFor(header.substring(7).trim()).flatMap(this::activeUser).ifPresent(user -> {
                SecurityContext context = SecurityContextHolder.createEmptyContext();
                context.setAuthentication(UsernamePasswordAuthenticationToken.authenticated(user, null, user.getAuthorities()));
                SecurityContextHolder.setContext(context);
            });
        }
        chain.doFilter(request, response);
    }

    /** The account behind the session, unless it was removed or disabled after the session started. */
    private Optional<UserDetails> activeUser(String username) {
        try {
            UserDetails user = users.loadUserByUsername(username);
            return user.isEnabled() && user.isAccountNonLocked() ? Optional.of(user) : Optional.empty();
        } catch (UsernameNotFoundException removed) {
            return Optional.empty();
        }
    }
}
