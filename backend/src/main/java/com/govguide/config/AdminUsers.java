package com.govguide.config;

import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/** Usernames allowed to use the admin dashboard and the content reload. Empty by default: nobody is an admin. */
public record AdminUsers(Set<String> usernames) {

    public static AdminUsers parse(String configured) {
        if (configured == null || configured.isBlank()) return new AdminUsers(Set.of());
        return new AdminUsers(Arrays.stream(configured.split(","))
                .map(name -> name.trim().toLowerCase(Locale.ROOT))
                .filter(name -> !name.isEmpty())
                .collect(Collectors.toUnmodifiableSet()));
    }

    public boolean contains(String username) {
        return username != null && usernames.contains(username.toLowerCase(Locale.ROOT));
    }
}
