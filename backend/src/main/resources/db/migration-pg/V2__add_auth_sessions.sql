-- Sign-in sessions. Only the SHA-256 hash of each token is stored.
CREATE TABLE auth_session (
    token_hash CHAR(64) PRIMARY KEY,
    username VARCHAR(100) NOT NULL REFERENCES app_user (username) ON DELETE CASCADE,
    expires_at BIGINT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_auth_session_expires ON auth_session (expires_at);
