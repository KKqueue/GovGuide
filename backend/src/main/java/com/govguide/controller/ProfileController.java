package com.govguide.controller;

import com.govguide.dto.ApiResponse;
import com.govguide.dto.ProfileRequest;
import com.govguide.dto.ProfileResponse;
import com.govguide.service.ProfileService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** The signed-in person's own "About you" details. Nobody else's can be read or changed here. */
@RestController
@RequestMapping("/api/v1/profile")
public class ProfileController {

    private final ProfileService profileService;

    public ProfileController(ProfileService profileService) {
        this.profileService = profileService;
    }

    @GetMapping
    public ApiResponse<ProfileResponse> getProfile(Authentication authentication) {
        return ApiResponse.ok(profileService.get(authentication.getName()));
    }

    @PutMapping
    public ApiResponse<ProfileResponse> updateProfile(Authentication authentication, @Valid @RequestBody ProfileRequest request) {
        return ApiResponse.ok(profileService.update(authentication.getName(), request));
    }

    /** Forgets everything the person told us here. Their account, checklists and wallet stay. */
    @DeleteMapping
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteProfile(Authentication authentication) {
        profileService.delete(authentication.getName());
    }
}
