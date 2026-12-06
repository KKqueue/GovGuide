package com.govguide.dto;

import com.govguide.persistence.ProfileRecord;
import java.util.Optional;

/** The person's "About you" details; answered is false until they first save them. */
public record ProfileResponse(
        boolean answered,
        String accountType,
        String name,
        String state,
        String email,
        String agencyName,
        String agencyKind,
        boolean agencyUpdates) {

    public static ProfileResponse of(Optional<ProfileRecord> stored) {
        return stored.map(p -> new ProfileResponse(true, p.accountType(), p.name(), p.state(), p.email(),
                        p.agencyName(), p.agencyKind(), p.agencyUpdates()))
                .orElseGet(() -> new ProfileResponse(false, "INDIVIDUAL", null, null, null, null, null, false));
    }
}
