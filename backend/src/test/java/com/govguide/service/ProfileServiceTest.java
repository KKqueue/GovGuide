package com.govguide.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.govguide.dto.ProfileRequest;
import com.govguide.dto.ProfileResponse;
import com.govguide.persistence.InMemoryProfilePersistence;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class ProfileServiceTest {

    @TempDir
    Path dataDir;

    private ProfileService service() {
        return new ProfileService(new InMemoryProfilePersistence(dataDir.toString()));
    }

    @Test
    void detailsAreKeptAcrossARestart() {
        service().update("priya", new ProfileRequest("INDIVIDUAL", "Priya", "KA", "priya@example.in", null, null, false));

        ProfileResponse again = service().get("priya");

        assertThat(again.answered()).isTrue();
        assertThat(again.name()).isEqualTo("Priya");
        assertThat(again.state()).isEqualTo("KA");
        assertThat(again.email()).isEqualTo("priya@example.in");
        assertThat(service().get("someone-else").answered()).isFalse();
    }

    @Test
    void anIndividualKeepsNoAgencyDetailsEvenIfTheyWereOnceAnAgency() {
        ProfileService service = service();
        service.update("ravi", new ProfileRequest("AGENCY", "Ravi", "MH", "ravi@example.in", "Ravi Cyber Point", "CYBER_CAFE", true));

        ProfileResponse now = service.update("ravi",
                new ProfileRequest("INDIVIDUAL", "Ravi", "MH", "ravi@example.in", "Ravi Cyber Point", "CYBER_CAFE", true));

        assertThat(now.accountType()).isEqualTo("INDIVIDUAL");
        assertThat(now.agencyName()).isNull();
        assertThat(now.agencyKind()).isNull();
        assertThat(now.agencyUpdates()).isFalse();
    }

    @Test
    void blankAnswersAreStoredAsNoAnswer() {
        ProfileResponse saved = service().update("asha", new ProfileRequest("AGENCY", "   ", "", " ", "  ", "", false));

        assertThat(saved.name()).isNull();
        assertThat(saved.state()).isNull();
        assertThat(saved.email()).isNull();
        assertThat(saved.agencyName()).isNull();
        assertThat(saved.agencyKind()).isNull();
    }

    @Test
    void forgettingRemovesTheDetailsForGood() {
        service().update("meena", new ProfileRequest("INDIVIDUAL", "Meena", "TN", null, null, null, false));

        service().delete("meena");

        assertThat(service().get("meena").answered()).isFalse();
    }

    @Test
    void theStateListMatchesTheAppsThirtySixStatesAndUnionTerritories() {
        assertThat(ProfileService.STATES).hasSize(36).contains("TN", "KA", "MH", "DL", "LA", "DH");
    }
}
