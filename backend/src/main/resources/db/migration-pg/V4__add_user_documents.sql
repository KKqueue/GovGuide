-- Document wallet: the common documents (Aadhaar, PAN, photographs, address proof) a person has said they have.
-- Only the kind of document is stored, never its number or a copy of it.
CREATE TABLE user_document (
    username VARCHAR(100) NOT NULL REFERENCES app_user (username) ON DELETE CASCADE,
    document VARCHAR(40) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (username, document)
);
