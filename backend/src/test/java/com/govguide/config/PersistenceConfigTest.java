package com.govguide.config;

import static org.junit.jupiter.api.Assertions.assertFalse;

import org.junit.jupiter.api.Test;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

class PersistenceConfigTest {

    /**
     * Without a database there is no transaction to roll back, so a checklist tick that clashes with another
     * one must be retried (ChecklistTaskService), not refused as it would be inside a database transaction.
     */
    @Test
    void theFileStoreIsNotTakenForADatabaseTransaction() {
        Boolean active = new TransactionTemplate(new PersistenceConfig().noOpTransactionManager())
                .execute(status -> TransactionSynchronizationManager.isActualTransactionActive());
        assertFalse(active);
    }
}
