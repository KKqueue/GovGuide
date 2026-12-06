package com.govguide.persistence;

import java.util.Set;

/** Which common documents (Aadhaar, PAN, photographs, address proof) each person has said they have. */
public interface WalletPersistence {
    Set<String> find(String ownerId);
    void save(String ownerId, Set<String> documents);
}
