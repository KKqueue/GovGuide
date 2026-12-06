package com.govguide.controller;

import com.govguide.dto.ApiResponse;
import com.govguide.dto.WalletRequest;
import com.govguide.dto.WalletResponse;
import com.govguide.service.WalletService;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/wallet")
public class WalletController {

    private final WalletService walletService;

    public WalletController(WalletService walletService) {
        this.walletService = walletService;
    }

    @GetMapping
    public ApiResponse<WalletResponse> getWallet(Authentication authentication) {
        return ApiResponse.ok(walletService.get(authentication.getName()));
    }

    @PutMapping
    public ApiResponse<WalletResponse> updateWallet(Authentication authentication, @Valid @RequestBody WalletRequest request) {
        return ApiResponse.ok(walletService.update(authentication.getName(), request));
    }
}
