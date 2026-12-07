package com.govguide.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.govguide.content.ServiceContentRepository;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** State versions: each state's own place to apply, fees and office, kept beside the service files. */
class StateVersionsTest {

    private static final String TAMIL_NADU = """
            {
              "stateCode": "TN",
              "name": { "en": "Tamil Nadu", "hi": "तमिलनाडु" },
              "checkedOn": "2026-12-06",
              "services": {
                "CASTE_CERTIFICATE": {
                  "localName": "Community Certificate",
                  "scope": "STATE",
                  "apply": [{ "mode": "ONLINE", "label": "Test portal", "url": "https://example.gov.in/apply",
                              "sourceUrl": "https://example.gov.in/apply", "quote": "Apply online here" }],
                  "fees": [{ "amount": 60, "unit": "INR", "covers": "service charge", "coversHi": "सेवा शुल्क",
                             "sourceUrl": "https://example.gov.in/fees", "quote": "Service charge Rs.60" }]
                }
              }
            }
            """;

    @TempDir
    Path content;

    private Path services;

    @BeforeEach
    void copyTheRealServices() throws IOException {
        services = Files.createDirectories(content.resolve("services"));
        try (Stream<Path> files = Files.list(Path.of("../content/services"))) {
            for (Path file : files.toList()) Files.copy(file, services.resolve(file.getFileName()));
        }
        Files.createDirectories(content.resolve("states"));
    }

    private ServiceCatalogueService catalogue() {
        return new ServiceCatalogueService(new ServiceContentRepository(new ObjectMapper(), services.toString()));
    }

    @Test
    void aServiceListsTheStatesThatHaveTheirOwnVersionOfIt() throws IOException {
        Files.writeString(content.resolve("states/TN.json"), TAMIL_NADU);
        ServiceCatalogueService catalogue = catalogue();

        JsonNode caste = catalogue.getServiceForApi("CASTE_CERTIFICATE");
        assertEquals(List.of("TN"), names(caste.path("statesAvailable")));
        assertTrue(catalogue.getServiceForApi("INCOME_CERTIFICATE").path("statesAvailable").isEmpty());
    }

    @Test
    void aStateVersionGivesTheFactsAndTheirPagesButKeepsTheQuotesForReviewers() throws IOException {
        Files.writeString(content.resolve("states/TN.json"), TAMIL_NADU);

        JsonNode version = catalogue().getStateVersion("CASTE_CERTIFICATE", "tn");

        assertEquals("TN", version.path("stateCode").asText());
        assertEquals("Tamil Nadu", version.path("stateName").path("en").asText());
        assertEquals("2026-12-06", version.path("checkedOn").asText());
        assertEquals("Community Certificate", version.path("localName").asText());
        assertEquals(60, version.path("fees").get(0).path("amount").asInt());
        assertEquals("https://example.gov.in/fees", version.path("fees").get(0).path("sourceUrl").asText());
        assertEquals("सेवा शुल्क", version.path("fees").get(0).path("coversHi").asText(), "the Hindi of each text reaches the page");
        assertFalse(version.toString().contains("quote"), "quotes are evidence for reviewers, not page text");
    }

    @Test
    void aStateOrServiceNotYetResearchedIsNotFound() throws IOException {
        Files.writeString(content.resolve("states/TN.json"), TAMIL_NADU);
        ServiceCatalogueService catalogue = catalogue();

        assertThrows(NoSuchElementException.class, () -> catalogue.getStateVersion("CASTE_CERTIFICATE", "KA"));
        assertThrows(NoSuchElementException.class, () -> catalogue.getStateVersion("INCOME_CERTIFICATE", "TN"));
    }

    @Test
    void withoutAStatesFolderEveryServiceSimplyHasNone() throws IOException {
        Files.delete(content.resolve("states"));

        assertTrue(catalogue().getServiceForApi("CASTE_CERTIFICATE").path("statesAvailable").isEmpty());
    }

    @Test
    void aStateFileForACentralServiceOrUnderTheWrongNameIsRefused() throws IOException {
        Files.writeString(content.resolve("states/TN.json"), TAMIL_NADU.replace("CASTE_CERTIFICATE", "PASSPORT_FRESH_ORDINARY"));
        assertThrows(IllegalStateException.class, () -> catalogue().getServiceForApi("CASTE_CERTIFICATE"));

        Files.delete(content.resolve("states/TN.json"));
        Files.writeString(content.resolve("states/KA.json"), TAMIL_NADU);
        assertThrows(IllegalStateException.class, () -> catalogue().getServiceForApi("CASTE_CERTIFICATE"));
    }

    /** The real state files: every fact carries the official page it came from and the words that prove it. */
    @Test
    void everyPublishedStateFactPointsToAnOfficialGovernmentPage() throws IOException {
        ServiceContentRepository repository = new ServiceContentRepository(new ObjectMapper(), "../content/services");
        assertFalse(repository.findStates().isEmpty(), "content/states holds the researched states");
        for (JsonNode state : repository.findStates().values()) {
            String code = state.path("stateCode").asText();
            assertFalse(state.path("name").path("en").asText().isBlank(), code + " has an English name");
            assertFalse(state.path("name").path("hi").asText().isBlank(), code + " has a Hindi name");
            assertTrue(state.path("checkedOn").asText().matches("\\d{4}-\\d{2}-\\d{2}"), code + " says when it was checked");
            state.path("services").fields().forEachRemaining(entry -> {
                List<JsonNode> facts = new java.util.ArrayList<>();
                entry.getValue().path("apply").forEach(facts::add);
                entry.getValue().path("fees").forEach(facts::add);
                if (entry.getValue().has("office")) facts.add(entry.getValue().path("office"));
                if (entry.getValue().has("timeLimit")) facts.add(entry.getValue().path("timeLimit"));
                assertFalse(facts.isEmpty(), code + "/" + entry.getKey() + " has at least one fact");
                for (JsonNode fact : facts) {
                    String where = code + "/" + entry.getKey() + ": " + fact.path("sourceUrl").asText();
                    String host = java.net.URI.create(fact.path("sourceUrl").asText()).getHost();
                    assertTrue(fact.path("sourceUrl").asText().startsWith("http") && (host.endsWith(".gov.in") || host.endsWith(".nic.in")), where + " is an official page");
                    assertFalse(fact.path("quote").asText().isBlank(), where + " keeps the words that prove it");
                    if (fact.has("url")) assertTrue(fact.path("url").asText().matches("https?://[a-z].*"), where + " links to a named site");
                }
            });
        }
    }

    /** The real state files: the Hindi page shows every state text in Hindi, never the English alone. */
    @Test
    void everyPublishedStateTextHasItsHindi() throws IOException {
        ServiceContentRepository repository = new ServiceContentRepository(new ObjectMapper(), "../content/services");
        for (JsonNode state : repository.findStates().values()) {
            String code = state.path("stateCode").asText();
            state.path("services").fields().forEachRemaining(entry -> {
                JsonNode version = entry.getValue();
                String where = code + "/" + entry.getKey();
                assertHindi(version, "localName", where);
                version.path("apply").forEach(place -> assertHindi(place, "label", where + " apply"));
                version.path("fees").forEach(fee -> assertHindi(fee, "covers", where + " fee"));
                assertHindi(version.path("office"), "text", where + " office");
                assertHindi(version.path("timeLimit"), "basis", where + " time limit");
            });
        }
    }

    private static void assertHindi(JsonNode item, String field, String where) {
        if (!item.hasNonNull(field)) return;
        String hindi = item.path(field + "Hi").asText();
        assertTrue(hindi.codePoints().anyMatch(c -> c >= 0x0900 && c <= 0x097F), where + " has " + field + "Hi in Hindi");
    }

    private static List<String> names(JsonNode array) {
        return Stream.iterate(0, i -> i < array.size(), i -> i + 1).map(i -> array.get(i).asText()).toList();
    }
}
