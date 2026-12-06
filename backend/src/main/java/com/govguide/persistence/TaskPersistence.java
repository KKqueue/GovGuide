package com.govguide.persistence;

import java.util.List;
import java.util.Optional;

public interface TaskPersistence {
    String persistenceLabel();
    Optional<TaskRecord> find(String taskId, String ownerId);

    /** Like find, but in a database other writers of this task wait until the current transaction ends. */
    default Optional<TaskRecord> findForUpdate(String taskId, String ownerId) {
        return find(taskId, ownerId);
    }
    List<TaskRecord> findByOwner(String ownerId);
    TaskRecord save(TaskRecord task);
    List<TaskRecord> findAllRecords();
}
