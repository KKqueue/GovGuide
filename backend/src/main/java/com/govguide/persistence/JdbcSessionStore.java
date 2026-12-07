package com.govguide.persistence;

import java.util.List;
import java.util.Optional;
import org.springframework.jdbc.core.JdbcTemplate;

public class JdbcSessionStore implements SessionStore {
    private final JdbcTemplate jdbc;

    public JdbcSessionStore(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public void save(String tokenHash, String username, long expiresAtMillis) {
        jdbc.update("INSERT INTO auth_session (token_hash, username, expires_at) VALUES (?, ?, ?)",
                tokenHash, username, expiresAtMillis);
    }

    @Override
    public Optional<String> findUsername(String tokenHash, long nowMillis) {
        List<String> found = jdbc.queryForList(
                "SELECT username FROM auth_session WHERE token_hash = ? AND expires_at > ?", String.class, tokenHash, nowMillis);
        return found.stream().findFirst();
    }

    @Override
    public void delete(String tokenHash) {
        jdbc.update("DELETE FROM auth_session WHERE token_hash = ?", tokenHash);
    }

    @Override
    public void deleteExpired(long nowMillis) {
        jdbc.update("DELETE FROM auth_session WHERE expires_at <= ?", nowMillis);
    }

    @Override
    public void deleteForUser(String username) {
        jdbc.update("DELETE FROM auth_session WHERE username = ?", username);
    }
}
