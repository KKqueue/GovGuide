package com.govguide.content;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Repository;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.govguide.validation.ContentGraphValidator;

import jakarta.annotation.PostConstruct;

@Repository
public class ServiceContentRepository {

    private static final Logger logger = LoggerFactory.getLogger(ServiceContentRepository.class);

    private final ObjectMapper objectMapper;
    private final Path contentRoot;
    private volatile List<JsonNode> cachedContent;
    private volatile Map<String, JsonNode> cachedStates = Map.of();

    public ServiceContentRepository(
            ObjectMapper objectMapper,
            @Value("${app.content.root}") String contentRoot) {
        this.objectMapper = objectMapper;
        this.contentRoot = Path.of(contentRoot).toAbsolutePath().normalize();
    }

    @PostConstruct
    public void reload() {
        try (Stream<Path> files = Files.list(contentRoot)) {
            List<JsonNode> records = files
                    .filter(path -> path.getFileName().toString().endsWith(".json"))
                    .sorted(Comparator.comparing(Path::toString))
                    .map(this::read)
                    .toList();
            ContentGraphValidator.validateCatalog(records);
            Map<String, JsonNode> states = readStates(records);
            cachedContent = records;
            cachedStates = states;
            logger.info("Loaded {} government service content files and {} state versions from {}",
                    records.size(), states.size(), contentRoot);
        } catch (IOException exception) {
            throw new IllegalStateException("Government service content is unavailable", exception);
        }
    }

    public List<JsonNode> findAll() {
        List<JsonNode> content = cachedContent;
        if (content == null) {
            reload();
            content = cachedContent;
        }
        return content;
    }

    /** Each state's own details for the services it runs, by state code (TN, KA, ...), in code order. */
    public Map<String, JsonNode> findStates() {
        findAll();
        return cachedStates;
    }

    // State versions sit beside the service files (content/states/TN.json), so every setup that
    // points at content/services finds them without a setting of its own. The folder is optional.
    private Map<String, JsonNode> readStates(List<JsonNode> services) throws IOException {
        Path statesRoot = contentRoot.resolveSibling("states");
        if (!Files.isDirectory(statesRoot)) return Map.of();
        Set<String> stateRun = services.stream()
                .filter(service -> "STATE".equals(service.path("jurisdiction").asText()))
                .map(service -> service.path("serviceCode").asText())
                .collect(Collectors.toSet());
        Map<String, JsonNode> states = new TreeMap<>();
        try (Stream<Path> files = Files.list(statesRoot)) {
            for (Path path : files.filter(file -> file.getFileName().toString().endsWith(".json")).sorted().toList()) {
                JsonNode state = read(path);
                String fileName = path.getFileName().toString();
                String stateCode = state.path("stateCode").asText();
                if (!fileName.equals(stateCode + ".json")) {
                    throw new IllegalStateException(fileName + " must hold stateCode " + fileName.replace(".json", ""));
                }
                state.path("services").fieldNames().forEachRemaining(serviceCode -> {
                    if (!stateRun.contains(serviceCode)) {
                        throw new IllegalStateException(fileName + " describes " + serviceCode + ", which is not a state-run service");
                    }
                });
                states.put(stateCode, state);
            }
        }
        return Collections.unmodifiableMap(states);
    }

    public JsonNode findByCode(String serviceCode) {
        return findAll().stream()
                .filter(record -> serviceCode.equals(record.path("serviceCode").asText()))
                .findFirst()
                .orElseThrow(() -> new NoSuchElementException("Service not found: " + serviceCode));
    }

    private JsonNode read(Path path) {
        try {
            return objectMapper.readTree(path.toFile());
        } catch (IOException exception) {
            throw new IllegalStateException("Invalid government service content: " + path.getFileName(), exception);
        }
    }
}
