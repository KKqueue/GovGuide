package com.govguide.persistence;

/**
 * What a person chose to tell us about themselves. Only the account type is always there; the rest may be null.
 * The agency fields are kept only for agency accounts.
 */
public record ProfileRecord(
        String accountType,
        String name,
        String state,
        String email,
        String agencyName,
        String agencyKind,
        boolean agencyUpdates) {
}
