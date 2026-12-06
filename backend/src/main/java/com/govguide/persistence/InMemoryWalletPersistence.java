package com.govguide.persistence;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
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
public class InMemoryWalletPersistence implements WalletPersistence {

    private static final Logger log = LoggerFactory.getLogger(InMemoryWalletPersistence.class);
    private final ConcurrentMap<String, Set<String>> wallets = new ConcurrentHashMap<>();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final Path walletFile;

    public InMemoryWalletPersistence(@Value("${app.data.dir:data}") String dataDir) {
        this.walletFile = Path.of(dataDir, "wallet.json");
        loadFromFile();
    }

    @Override
    public Set<String> find(String ownerId) {
        return wallets.getOrDefault(ownerId, Set.of());
    }

    @Override
    public void save(String ownerId, Set<String> documents) {
        if (documents.isEmpty()) wallets.remove(ownerId);
        else wallets.put(ownerId, Set.copyOf(documents));
        persistToFile();
    }

    private void loadFromFile() {
        if (!Files.exists(walletFile)) return;
        try {
            Map<String, Set<String>> stored = objectMapper.readValue(walletFile.toFile(), new TypeReference<>() {});
            stored.forEach((owner, documents) -> wallets.put(owner, Set.copyOf(documents)));
            log.info("Loaded {} document wallets from {}", stored.size(), walletFile);
        } catch (IOException e) {
            log.warn("Failed to load document wallets from {}: {}", walletFile, e.getMessage());
        }
    }

    private synchronized void persistToFile() {
        try {
            Files.createDirectories(walletFile.getParent());
            objectMapper.writerWithDefaultPrettyPrinter().writeValue(walletFile.toFile(), new TreeMap<>(wallets));
        } catch (IOException e) {
            log.error("Failed to persist document wallets to {}: {}", walletFile, e.getMessage());
        }
    }
}
