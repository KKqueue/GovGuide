package com.govguide.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.govguide.exception.ApiError;
import java.io.IOException;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authorization.AuthorizationDecision;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.userdetails.User;
import org.springframework.security.core.userdetails.UserDetails;
import com.govguide.persistence.FileBackedUserDetailsManager;
import com.govguide.persistence.FileSessionStore;
import com.govguide.persistence.GovGuideUserManager;
import com.govguide.persistence.JdbcSessionStore;
import com.govguide.persistence.SessionStore;
import com.govguide.service.SessionService;
import java.time.Clock;
import java.time.Duration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    @Value("${app.cors.allowed-origins}")
    private String corsAllowedOrigins;

    @Value("${app.csp.connect-src:self}")
    private String cspConnectSrc;

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    @Profile("!db")
    GovGuideUserManager fileBackedUserDetailsService(
            @Value("${app.auth.users:}") String configuredUsers,
            @Value("${app.data.dir:data}") String dataDir,
            PasswordEncoder encoder) {
        List<UserDetails> users = new ArrayList<>();
        if (configuredUsers != null && !configuredUsers.isBlank()) {
            for (String entry : configuredUsers.split(",")) {
                String[] parts = entry.trim().split(":", 2);
                if (parts.length != 2 || parts[0].isBlank() || parts[1].isBlank()
                        || !parts[1].startsWith("{bcrypt}")) {
                    throw new IllegalStateException("APP_AUTH_USERS must contain username:{bcrypt}hash entries");
                }
                String encodedPassword = parts[1].trim().substring("{bcrypt}".length());
                users.add(User.withUsername(parts[0].trim())
                        .password(encodedPassword)
                        .roles("USER")
                        .build());
            }
        }
        Path usersFile = Paths.get(dataDir, "users.json");
        return new FileBackedUserDetailsManager(usersFile, users);
    }

    @Bean
    AdminUsers adminUsers(@Value("${app.admin.usernames:}") String configured,
            @Value("${app.admin.username:}") String owner) {
        // The owner's account (AdminAccountSetup) is an admin too; nobody can sign up under that name.
        return AdminUsers.parse(configured + "," + owner);
    }

    @Bean
    @Profile("!db")
    SessionStore fileSessionStore(@Value("${app.data.dir:data}") String dataDir) {
        return new FileSessionStore(Paths.get(dataDir, "sessions.json"));
    }

    @Bean
    @Profile("db")
    SessionStore jdbcSessionStore(JdbcTemplate jdbc) {
        return new JdbcSessionStore(jdbc);
    }

    @Bean
    SessionService sessionService(SessionStore store, @Value("${app.auth.session-days:30}") long sessionDays) {
        return new SessionService(store, Duration.ofDays(sessionDays), Clock.systemUTC());
    }

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, ObjectMapper objectMapper, RateLimitingFilter rateLimitingFilter, GovGuideUserManager userManager, AdminUsers adminUsers, SessionService sessionService) throws Exception {
        http
                .csrf(csrf -> csrf.disable())
                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .headers(headers -> {
                    headers.contentTypeOptions(cto -> { })
                        .frameOptions(fo -> fo.deny())
                        .httpStrictTransportSecurity(hsts -> hsts
                                .includeSubDomains(true)
                                .maxAgeInSeconds(31536000))
                        .referrerPolicy(rp -> rp.policy(
                                org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter
                                        .ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .permissionsPolicy(pp -> pp.policy(
                                "geolocation=(self), camera=(), microphone=()"));
                    final String connectSources = (cspConnectSrc != null && !cspConnectSrc.isBlank() && !"self".equals(cspConnectSrc))
                            ? "'self' " + cspConnectSrc : "'self'";
                    headers.contentSecurityPolicy(csp -> csp.policyDirectives(
                                "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com 'unsafe-inline'; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src " + connectSources));
                })
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(request -> !request.getRequestURI().startsWith("/api/")).permitAll()
                        .requestMatchers("/api/v1/services/_reload", "/api/v1/admin/**").access((authentication, context) -> {
                            Authentication user = authentication.get();
                            return new AuthorizationDecision(user != null && user.isAuthenticated()
                                    && !(user instanceof AnonymousAuthenticationToken) && adminUsers.contains(user.getName()));
                        })
                        .requestMatchers("/api/v1/health", "/api/v1/services", "/api/v1/services/**", "/api/v1/offices", "/api/v1/offices/**", "/api/v1/auth/register").permitAll()
                        .requestMatchers("/api/v1/feedback/service/**", "/api/v1/reviews/service/**").permitAll()
                        .requestMatchers("/api/v1/auth/**", "/api/v1/tasks/**", "/api/v1/applications/**",
                                "/api/v1/feedback/**", "/api/v1/reviews/**").authenticated()
                        .anyRequest().authenticated())
                .userDetailsService(userManager)
                .httpBasic(basic -> basic.authenticationEntryPoint(apiErrorEntryPoint(objectMapper)))
                .exceptionHandling(errors -> errors
                        .authenticationEntryPoint(apiErrorEntryPoint(objectMapper))
                        .accessDeniedHandler(apiErrorAccessDeniedHandler(objectMapper)))
                .addFilterBefore(rateLimitingFilter, org.springframework.security.web.authentication.www.BasicAuthenticationFilter.class)
                // Password (Basic) is still accepted everywhere, for older cached copies of the site and for scripts.
                .addFilterAfter(new BearerTokenFilter(sessionService, userManager),
                        org.springframework.security.web.authentication.www.BasicAuthenticationFilter.class);
        return http.build();
    }

    @Bean
    org.springframework.boot.web.servlet.FilterRegistrationBean<RateLimitingFilter> disableAutoRegistration(RateLimitingFilter filter) {
        var reg = new org.springframework.boot.web.servlet.FilterRegistrationBean<>(filter);
        reg.setEnabled(false);
        return reg;
    }

    @Bean
    CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration config = new CorsConfiguration();
        List<String> origins = Arrays.stream(corsAllowedOrigins.split(","))
                .map(String::trim)
                .filter(o -> !o.isBlank())
                .toList();
        config.setAllowedOrigins(origins);
        config.setAllowedMethods(List.of("GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }

    private AuthenticationEntryPoint apiErrorEntryPoint(ObjectMapper objectMapper) {
        return (request, response, exception) -> writeError(objectMapper, request.getRequestURI(), response,
                HttpStatus.UNAUTHORIZED, "Authentication required");
    }

    private AccessDeniedHandler apiErrorAccessDeniedHandler(ObjectMapper objectMapper) {
        return (request, response, exception) -> writeError(objectMapper, request.getRequestURI(), response,
                HttpStatus.FORBIDDEN, "Access denied");
    }

    private void writeError(ObjectMapper objectMapper, String path, jakarta.servlet.http.HttpServletResponse response,
            HttpStatus status, String message) throws IOException {
        response.setStatus(status.value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        objectMapper.writeValue(response.getOutputStream(), new ApiError(
                OffsetDateTime.now(), status.value(), status.getReasonPhrase(), message, path));
    }
}
