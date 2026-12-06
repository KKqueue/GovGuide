package com.govguide.persistence;

import java.util.HashSet;
import java.util.Set;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("db")
public class JdbcWalletPersistence implements WalletPersistence {
    private final JdbcTemplate jdbc;

    public JdbcWalletPersistence(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public Set<String> find(String ownerId) {
        return new HashSet<>(jdbc.queryForList("SELECT document FROM user_document WHERE username = ?", String.class, ownerId));
    }

    /** Replaces the person's list; the caller's transaction keeps the delete and inserts together. */
    @Override
    public void save(String ownerId, Set<String> documents) {
        jdbc.update("DELETE FROM user_document WHERE username = ?", ownerId);
        for (String document : documents) {
            jdbc.update("INSERT INTO user_document (username, document) VALUES (?, ?)", ownerId, document);
        }
    }
}
