package com.govguide.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The reviewed list (wallet-documents.json) of checklist items that are simply "your own Aadhaar", "your own PAN",
 * "passport-size photographs of you" or "proof of your home address". Someone who says they have one of these
 * gets those items ticked; items about someone else's document, a business, or a linked or special copy are not listed.
 */
final class WalletDocuments {

    /** document -> service -> requirement codes, as stored. */
    private static final Map<String, Map<String, List<String>>> LISTED = load();
    /** "service/requirement" -> document. */
    private static final Map<String, String> BY_ITEM = index(LISTED);

    private WalletDocuments() {
    }

    static Set<String> documents() {
        return LISTED.keySet();
    }

    /** The wallet document this checklist item asks for, or null when it is not one of them. */
    static String documentFor(String serviceCode, String requirementCode) {
        return BY_ITEM.get(serviceCode + "/" + requirementCode);
    }

    static Map<String, Map<String, List<String>>> listed() {
        return LISTED;
    }

    private static Map<String, Map<String, List<String>>> load() {
        try (InputStream in = WalletDocuments.class.getResourceAsStream("/wallet-documents.json")) {
            return new ObjectMapper().readValue(in, new TypeReference<LinkedHashMap<String, Map<String, List<String>>>>() { });
        } catch (IOException e) {
            throw new UncheckedIOException("wallet-documents.json is unreadable", e);
        }
    }

    private static Map<String, String> index(Map<String, Map<String, List<String>>> listed) {
        Map<String, String> byItem = new HashMap<>();
        listed.forEach((document, services) -> services.forEach((service, codes) -> codes.forEach(code -> {
            String earlier = byItem.put(service + "/" + code, document);
            if (earlier != null) throw new IllegalStateException(service + "/" + code + " is listed as both " + earlier + " and " + document);
        })));
        return Map.copyOf(byItem);
    }
}
