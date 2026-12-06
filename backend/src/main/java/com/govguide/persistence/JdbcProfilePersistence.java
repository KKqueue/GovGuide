package com.govguide.persistence;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.Optional;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

@Repository
@Profile("db")
public class JdbcProfilePersistence implements ProfilePersistence {
    private static final String COLUMNS =
            "account_type, display_name, state_code, email, agency_name, agency_kind, agency_updates";
    private final JdbcTemplate jdbc;

    public JdbcProfilePersistence(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    @Override
    public Optional<ProfileRecord> find(String ownerId) {
        return jdbc.query("SELECT " + COLUMNS + " FROM user_profile WHERE username = ?",
                JdbcProfilePersistence::row, ownerId).stream().findFirst();
    }

    @Override
    public void save(String ownerId, ProfileRecord p) {
        jdbc.update("INSERT INTO user_profile (username, " + COLUMNS + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?) "
                        + "ON CONFLICT (username) DO UPDATE SET account_type = EXCLUDED.account_type, "
                        + "display_name = EXCLUDED.display_name, state_code = EXCLUDED.state_code, email = EXCLUDED.email, "
                        + "agency_name = EXCLUDED.agency_name, agency_kind = EXCLUDED.agency_kind, "
                        + "agency_updates = EXCLUDED.agency_updates, updated_at = CURRENT_TIMESTAMP",
                ownerId, p.accountType(), p.name(), p.state(), p.email(), p.agencyName(), p.agencyKind(), p.agencyUpdates());
    }

    @Override
    public void delete(String ownerId) {
        jdbc.update("DELETE FROM user_profile WHERE username = ?", ownerId);
    }

    @Override
    public Collection<ProfileRecord> findAll() {
        return jdbc.query("SELECT " + COLUMNS + " FROM user_profile", JdbcProfilePersistence::row);
    }

    private static ProfileRecord row(ResultSet rs, int rowNum) throws SQLException {
        return new ProfileRecord(rs.getString("account_type"), rs.getString("display_name"), rs.getString("state_code"),
                rs.getString("email"), rs.getString("agency_name"), rs.getString("agency_kind"), rs.getBoolean("agency_updates"));
    }
}
