package com.govguide.service;

import com.govguide.dto.WalletRequest;
import com.govguide.dto.WalletResponse;
import com.govguide.persistence.WalletPersistence;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The person's document wallet: the common documents they have, ticked for them in every checklist. */
@Service
public class WalletService {

    private final WalletPersistence persistence;
    private final ChecklistTaskService tasks;

    public WalletService(WalletPersistence persistence, ChecklistTaskService tasks) {
        this.persistence = persistence;
        this.tasks = tasks;
    }

    public WalletResponse get(String ownerId) {
        return response(persistence.find(ownerId), 0);
    }

    @Transactional
    public WalletResponse update(String ownerId, WalletRequest request) {
        Set<String> documents = Set.copyOf(request.documents());
        for (String document : documents) {
            if (!WalletDocuments.documents().contains(document)) throw new IllegalArgumentException("The wallet does not hold that document");
        }
        persistence.save(ownerId, documents);
        return response(documents, tasks.applyWallet(ownerId, documents));
    }

    private static WalletResponse response(Set<String> documents, int itemsTicked) {
        List<String> available = List.copyOf(WalletDocuments.documents());
        return new WalletResponse(available.stream().filter(documents::contains).toList(), available, itemsTicked);
    }
}
