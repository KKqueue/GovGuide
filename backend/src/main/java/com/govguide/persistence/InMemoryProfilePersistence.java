package com.govguide.persistence;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!db")
public class InMemoryProfilePersistence implements ProfilePersistence {

    private static final Logger log = LoggerFactory.getLogger(InMemoryProfilePersistence.class);
    private final ConcurrentMap<String, ProfileRecord> profiles = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Path profileFile;

    public InMemoryProfilePersistence(@Value("${app.data.dir:data}") String dataDir) {
        this.profileFile = Path.of(dataDir, "profiles.json");
        loadFromFile();
    }

    @Override
    public Optional<ProfileRecord> find(String ownerId) {
        return Optional.ofNullable(profiles.get(ownerId));
    }

    @Override
    public void save(String ownerId, ProfileRecord profile) {
        profiles.put(ownerId, profile);
        persistToFile();
    }

    @Override
    public void delete(String ownerId) {
        if (profiles.remove(ownerId) != null) persistToFile();
    }

    @Override
    public Collection<ProfileRecord> findAll() {
        return List.copyOf(profiles.values());
    }

    private void loadFromFile() {
        if (!Files.exists(profileFile)) return;
        try {
            Map<String, ProfileRecord> stored = objectMapper.readValue(profileFile.toFile(), new TypeReference<>() {});
            profiles.putAll(stored);
            log.info("Loaded {} profiles from {}", stored.size(), profileFile);
        } catch (IOException e) {
            log.warn("Failed to load profiles from {}: {}", profileFile, e.getMessage());
        }
    }

    private synchronized void persistToFile() {
        try {
            Files.createDirectories(profileFile.getParent());
            objectMapper.writerWithDefaultPrettyPrinter().writeValue(profileFile.toFile(), new TreeMap<>(profiles));
        } catch (IOException e) {
            log.error("Failed to persist profiles to {}: {}", profileFile, e.getMessage());
        }
    }
}
