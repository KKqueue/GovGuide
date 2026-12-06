package com.govguide.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.Map;

/**
 * The explicit list (requirement-prerequisites.json) of checklist items whose document is issued by
 * another service in the catalogue. It replaces guessing the service from the letters of the item's code.
 */
final class PrerequisiteLinks {

    private static final Map<String, Map<String, String>> LINKS = load();

    private PrerequisiteLinks() {
    }

    /** The service that issues what this requirement asks for, or null when none is listed. */
    static String targetFor(String serviceCode, String requirementCode) {
        return LINKS.getOrDefault(serviceCode, Map.of()).get(requirementCode);
    }

    private static Map<String, Map<String, String>> load() {
        try (InputStream in = PrerequisiteLinks.class.getResourceAsStream("/requirement-prerequisites.json")) {
            return new ObjectMapper().readValue(in, new TypeReference<>() { });
        } catch (IOException e) {
            throw new UncheckedIOException("requirement-prerequisites.json is unreadable", e);
        }
    }
}
