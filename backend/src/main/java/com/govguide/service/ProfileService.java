package com.govguide.service;

import com.govguide.dto.ProfileRequest;
import com.govguide.dto.ProfileResponse;
import com.govguide.persistence.ProfilePersistence;
import com.govguide.persistence.ProfileRecord;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Service;

/** "About you": who the person is (individual or agency), their state and how to reach them, all by choice. */
@Service
public class ProfileService {

    /** The 28 states and 8 union territories, as in the app's state list (frontend-react/src/i18n/states.js). */
    static final Set<String> STATES = Set.of(
            "AN", "AP", "AR", "AS", "BR", "CH", "CG", "DH", "DL", "GA", "GJ", "HR", "HP", "JK", "JH", "KA", "KL", "LA",
            "LD", "MP", "MH", "MN", "ML", "MZ", "NL", "OD", "PY", "PB", "RJ", "SK", "TN", "TS", "TR", "UP", "UK", "WB");

    private final ProfilePersistence persistence;

    public ProfileService(ProfilePersistence persistence) {
        this.persistence = persistence;
    }

    public ProfileResponse get(String ownerId) {
        return ProfileResponse.of(persistence.find(ownerId));
    }

    public ProfileResponse update(String ownerId, ProfileRequest request) {
        String state = blankToNull(request.state());
        if (state != null) {
            state = state.toUpperCase(Locale.ROOT);
            if (!STATES.contains(state)) throw new IllegalArgumentException("That is not a state or union territory of India");
        }
        String email = blankToNull(request.email());
        if (email != null) email = email.toLowerCase(Locale.ROOT);
        boolean agency = "AGENCY".equals(request.accountType());
        if (agency && request.agencyUpdates() && email == null) {
            throw new IllegalArgumentException("Give an email address to get news about tools for agencies");
        }
        ProfileRecord profile = new ProfileRecord(request.accountType(), blankToNull(request.name()), state, email,
                agency ? blankToNull(request.agencyName()) : null,
                agency ? blankToNull(request.agencyKind()) : null,
                agency && request.agencyUpdates());
        persistence.save(ownerId, profile);
        return ProfileResponse.of(Optional.of(profile));
    }

    public void delete(String ownerId) {
        persistence.delete(ownerId);
    }

    private static String blankToNull(String value) {
        if (value == null) return null;
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
