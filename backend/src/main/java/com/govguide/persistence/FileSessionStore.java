package com.govguide.persistence;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Sessions kept in a JSON file next to users.json, for running without a database. */
public class FileSessionStore implements SessionStore {

    private static final Logger log = LoggerFactory.getLogger(FileSessionStore.class);
    private final Path file;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final ConcurrentHashMap<String, StoredSession> sessions = new ConcurrentHashMap<>();

    record StoredSession(String username, long expiresAt) { }

    public FileSessionStore(Path file) {
        this.file = file;
        if (Files.exists(file)) {
            try {
                sessions.putAll(objectMapper.readValue(file.toFile(), new TypeReference<Map<String, StoredSession>>() { }));
            } catch (IOException e) {
                log.warn("Failed to load sessions from {}: {}", file, e.getMessage());
            }
        }
    }

    @Override
    public void save(String tokenHash, String username, long expiresAtMillis) {
        sessions.put(tokenHash, new StoredSession(username, expiresAtMillis));
        persist();
    }

    @Override
    public Optional<String> findUsername(String tokenHash, long nowMillis) {
        StoredSession session = sessions.get(tokenHash);
        return session != null && session.expiresAt() > nowMillis ? Optional.of(session.username()) : Optional.empty();
    }

    @Override
    public void delete(String tokenHash) {
        if (sessions.remove(tokenHash) != null) persist();
    }

    @Override
    public void deleteExpired(long nowMillis) {
        if (sessions.values().removeIf(session -> session.expiresAt() <= nowMillis)) persist();
    }

    @Override
    public void deleteForUser(String username) {
        if (sessions.values().removeIf(session -> session.username().equals(username))) persist();
    }

    private synchronized void persist() {
        try {
            Files.createDirectories(file.toAbsolutePath().getParent());
            objectMapper.writeValue(file.toFile(), Map.copyOf(sessions));
        } catch (IOException e) {
            log.error("Failed to save sessions to {}: {}", file, e.getMessage());
        }
    }
}
