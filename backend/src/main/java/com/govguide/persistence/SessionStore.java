package com.govguide.persistence;

import java.util.Optional;

/** Sign-in sessions, keyed by the SHA-256 hash of the token. The token itself is never stored. */
public interface SessionStore {

    void save(String tokenHash, String username, long expiresAtMillis);

    /** The session's username, or empty when there is no such session or it has expired. */
    Optional<String> findUsername(String tokenHash, long nowMillis);

    void delete(String tokenHash);

    void deleteExpired(long nowMillis);

    /** Ends every session of one account, for example after its password was replaced. */
    void deleteForUser(String username);
}
