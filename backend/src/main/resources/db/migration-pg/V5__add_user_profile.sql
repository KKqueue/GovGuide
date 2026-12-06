-- "About you": what a person chose to tell us after signing up. Every field but the account type may be empty.
-- No phone number, date of birth or identity number is asked for or stored.
CREATE TABLE user_profile (
    username VARCHAR(100) PRIMARY KEY REFERENCES app_user (username) ON DELETE CASCADE,
    account_type VARCHAR(20) NOT NULL,
    display_name VARCHAR(80),
    state_code VARCHAR(2),
    email VARCHAR(254),
    agency_name VARCHAR(120),
    agency_kind VARCHAR(20),
    agency_updates BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT chk_user_profile_type CHECK (account_type IN ('INDIVIDUAL', 'AGENCY'))
);
