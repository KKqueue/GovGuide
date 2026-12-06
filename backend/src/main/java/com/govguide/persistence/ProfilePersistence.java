package com.govguide.persistence;

import java.util.Collection;
import java.util.Optional;

/** Each person's "About you" details, by username. */
public interface ProfilePersistence {
    Optional<ProfileRecord> find(String ownerId);
    void save(String ownerId, ProfileRecord profile);
    void delete(String ownerId);
    /** Every saved profile, for the counts on the admin dashboard. */
    Collection<ProfileRecord> findAll();
}
