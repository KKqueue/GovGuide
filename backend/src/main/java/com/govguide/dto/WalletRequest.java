package com.govguide.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.Set;

/** The documents the person has, by name (AADHAAR, PAN, PHOTO, ADDRESS_PROOF); the list replaces the stored one. */
public record WalletRequest(@NotNull @Size(max = 20) Set<String> documents) {
}
