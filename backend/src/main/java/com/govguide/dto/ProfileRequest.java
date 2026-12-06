package com.govguide.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * The "About you" details; the whole set replaces the stored one. Everything but the account type may be left out.
 * State is an ISO 3166-2:IN code (TN, KA, MH...). Agency details are dropped for an individual.
 */
public record ProfileRequest(
        @NotNull @Pattern(regexp = "INDIVIDUAL|AGENCY", message = "accountType must be INDIVIDUAL or AGENCY") String accountType,
        @Size(max = 80) String name,
        @Pattern(regexp = "|[A-Za-z]{2}", message = "state must be a two-letter state code") String state,
        // Spaces around it (a pasted address) are fine: they are trimmed before saving.
        @Size(max = 254) @Pattern(regexp = "\\s*([^@\\s]+@[^@\\s]+\\.[^@\\s]+)?\\s*", message = "email is not a valid address") String email,
        @Size(max = 120) String agencyName,
        @Pattern(regexp = "|CSC|STATE_CENTRE|CYBER_CAFE|CONSULTANT|CA_LEGAL|NGO|OTHER", message = "agencyKind is not one of the listed kinds") String agencyKind,
        boolean agencyUpdates) {
}
