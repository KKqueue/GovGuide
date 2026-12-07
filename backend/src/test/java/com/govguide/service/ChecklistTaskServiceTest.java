package com.govguide.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.govguide.dto.ChecklistUpdateRequest;
import com.govguide.dto.CreateChildTaskRequest;
import com.govguide.dto.CreateTaskRequest;
import com.govguide.dto.TaskResponse;
import com.govguide.dto.UpdateAnswersRequest;
import com.govguide.persistence.InMemoryTaskPersistence;
import com.govguide.persistence.InMemoryWalletPersistence;
import com.govguide.persistence.TaskRecord;
import java.nio.file.Path;
import java.util.ConcurrentModificationException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mockito;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class ChecklistTaskServiceTest {

    @TempDir
    Path tempDir;

    private final ObjectMapper mapper = new ObjectMapper();

    @Test
    void preservesParentProgressAndCompletesItWhenChildIsReady() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode parent = mapper.readTree(parentJson("REQUIRED", "VERIFIED", false));
        JsonNode child = mapper.readTree(childJson(false));
        Mockito.when(catalogue.getService("PARENT")).thenReturn(parent);
        Mockito.when(catalogue.getService("CHILD")).thenReturn(child);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse root = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "test-user");
        TaskResponse nested = tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("REQ", null), "test-user");
        assertEquals(root.taskId(), nested.parentTaskId());
        assertEquals("NEEDS_VERIFICATION", tasks.getTask(root.taskId(), "test-user").checklistStates().get("REQ"));
        assertEquals(0, tasks.getTask(root.taskId(), "test-user").progressPercentage());

        TaskResponse childUpdated = tasks.updateChecklist(
                nested.taskId(), "CHILD_REQ", new ChecklistUpdateRequest("COMPLETED"), "test-user");
        assertEquals("READY_TO_APPLY", childUpdated.state());
        assertEquals(100, childUpdated.progressPercentage());
        TaskResponse parentUpdated = tasks.getTask(root.taskId(), "test-user");
        assertEquals("COMPLETED", parentUpdated.checklistStates().get("REQ"));
        assertEquals("READY_TO_APPLY", parentUpdated.state());
        assertEquals(100, parentUpdated.progressPercentage());
        assertEquals(root.taskId(), tasks.getParentTask(nested.taskId(), "test-user").taskId());
    }

    @Test
    void preventsDuplicateChildrenAndCircularNavigation() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode parent = mapper.readTree(parentJson("REQUIRED", "VERIFIED", false));
        JsonNode child = mapper.readTree(childJson(true));
        Mockito.when(catalogue.getService("PARENT")).thenReturn(parent);
        Mockito.when(catalogue.getService("CHILD")).thenReturn(child);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse root = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "test-user");
        TaskResponse first = tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("REQ", null), "test-user");
        TaskResponse duplicate = tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("REQ", null), "test-user");
        assertEquals(first.taskId(), duplicate.taskId());
        assertThrows(IllegalArgumentException.class,
                () -> tasks.createChildTask(first.taskId(), new CreateChildTaskRequest("CHILD_REQ", null), "test-user"));
    }

    @Test
    void keepsParentUnresolvedWhenAnotherMandatoryRequirementRemainsIncomplete() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode parent = mapper.readTree(parentWithIndependentRequirementJson());
        JsonNode child = mapper.readTree(childJson(false));
        Mockito.when(catalogue.getService("PARENT")).thenReturn(parent);
        Mockito.when(catalogue.getService("CHILD")).thenReturn(child);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse root = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "test-user");
        TaskResponse nested = tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("REQ", null), "test-user");
        TaskResponse childUpdated = tasks.updateChecklist(
                nested.taskId(), "CHILD_REQ", new ChecklistUpdateRequest("COMPLETED"), "test-user");

        TaskResponse parentUpdated = tasks.getTask(root.taskId(), "test-user");
        assertEquals("COMPLETED", parentUpdated.checklistStates().get("REQ"));
        assertEquals("NOT_REVIEWED", parentUpdated.checklistStates().get("OTHER_REQ"));
        assertEquals("PREPARING_DOCUMENTS", parentUpdated.state());
        assertEquals(1, parentUpdated.completedItems());
        assertEquals(1, parentUpdated.remainingItems());
        assertEquals(50, parentUpdated.progressPercentage());
        assertEquals("READY_TO_APPLY", childUpdated.state());
    }

    @Test
    void enforcesNestedDepthBoundaryWithoutCreatingProhibitedChild() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Map<String, JsonNode> services = new java.util.HashMap<>();
        for (int index = 0; index <= 17; index++) {
            String serviceCode = "CHAIN_" + index;
            String requirementCode = "REQ_" + index;
            String dependency = index < 17
                    ? ",\"dependencies\":[{\"dependencyCode\":\"DEP_" + index
                        + "\",\"sourceRequirementCode\":\"" + requirementCode
                        + "\",\"prerequisiteServiceCode\":\"CHAIN_" + (index + 1)
                        + "\",\"dependencyKind\":\"REQUIRED\",\"evidenceStatus\":\"VERIFIED\"}]"
                    : "";
            services.put(serviceCode, mapper.readTree(
                    "{\"serviceCode\":\"" + serviceCode
                            + "\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\""
                            + ",\"conditions\":[],\"sources\":[],\"requirements\":[{\"requirementCode\":\""
                            + requirementCode + "\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"}]"
                            + dependency + "}"));
        }
        Mockito.when(catalogue.getService(Mockito.anyString())).thenAnswer(invocation ->
                services.get(invocation.getArgument(0)));
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse current = tasks.createTask(new CreateTaskRequest("CHAIN_0", Map.of()), "test-user");
        for (int index = 0; index < 16; index++) {
            current = tasks.createChildTask(current.taskId(),
                    new CreateChildTaskRequest("REQ_" + index, null), "test-user");
        }
        TaskResponse depthBoundary = current;
        assertEquals("CHAIN_16", depthBoundary.serviceCode());
        assertThrows(IllegalArgumentException.class,
                () -> tasks.createChildTask(depthBoundary.taskId(),
                        new CreateChildTaskRequest("REQ_16", null), "test-user"));

        TaskResponse boundaryTask = tasks.getTask(depthBoundary.taskId(), "test-user");
        assertFalse(boundaryTask.childTaskIds().containsKey("DEP_16"));
        assertEquals("CHAIN_15", tasks.getParentTask(depthBoundary.taskId(), "test-user").serviceCode());
    }

    @Test
    void doesNotOpenUnverifiedOrInapplicableDependencies() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode conditional = mapper.readTree(conditionalParentJson());
        JsonNode child = mapper.readTree(childJson(false));
        Mockito.when(catalogue.getService("PARENT")).thenReturn(conditional);
        Mockito.when(catalogue.getService("CHILD")).thenReturn(child);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse noContext = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "test-user");
        assertThrows(java.util.NoSuchElementException.class,
                () -> tasks.createChildTask(noContext.taskId(), new CreateChildTaskRequest("REQ", null), "test-user"));

        TaskResponse applicable = tasks.createTask(new CreateTaskRequest("PARENT", Map.of("applicant.age", 21)), "test-user");
        assertEquals("CHILD", tasks.createChildTask(applicable.taskId(), new CreateChildTaskRequest("REQ", null), "test-user").serviceCode());
    }

    @Test
    void requiresExplicitChoiceForAlternativeDependencies() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode parent = mapper.readTree(parentJson("ALTERNATIVE", "VERIFIED", true));
        JsonNode child = mapper.readTree(childJson(false));
        Mockito.when(catalogue.getService("PARENT")).thenReturn(parent);
        Mockito.when(catalogue.getService("CHILD")).thenReturn(child);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));
        TaskResponse root = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "test-user");
        assertThrows(IllegalArgumentException.class,
                () -> tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("REQ", null), "test-user"));
    }

    @Test
    void isolatesTasksByOwner() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode parent = mapper.readTree(parentJson("REQUIRED", "VERIFIED", false));
        Mockito.when(catalogue.getService("PARENT")).thenReturn(parent);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse aliceTask = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "alice");
        assertThrows(java.util.NoSuchElementException.class, () -> tasks.getTask(aliceTask.taskId(), "bob"));
        assertThrows(java.util.NoSuchElementException.class, () -> tasks.updateChecklist(
                aliceTask.taskId(), "REQ", new ChecklistUpdateRequest("COMPLETED"), "bob"));
    }

    @Test
    void supportsMultipleTasksForTheSameUserAndService() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode parent = mapper.readTree(parentJson("REQUIRED", "VERIFIED", false));
        Mockito.when(catalogue.getService("PARENT")).thenReturn(parent);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse first = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "alice");
        TaskResponse second = tasks.createTask(new CreateTaskRequest("PARENT", Map.of("case", "second")), "alice");

        assertFalse(first.taskId().equals(second.taskId()));
        assertEquals("PARENT", tasks.getTask(first.taskId(), "alice").serviceCode());
        assertEquals("PARENT", tasks.getTask(second.taskId(), "alice").serviceCode());
    }

    @Test
    void listsOnlyThePersonsOwnMainChecklistsMostCompleteFirst() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("PARENT")).thenReturn(mapper.readTree(parentJson("REQUIRED", "VERIFIED", false)));
        Mockito.when(catalogue.getService("CHILD")).thenReturn(mapper.readTree(childJson(false)));
        Mockito.when(catalogue.getService("TRACKED")).thenReturn(mapper.readTree(twoRequirementJson("VERIFIED")));
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse parent = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "alice");
        tasks.createChildTask(parent.taskId(), new CreateChildTaskRequest("REQ", null), "alice");
        TaskResponse tracked = tasks.createTask(new CreateTaskRequest("TRACKED", Map.of()), "alice");
        tasks.updateChecklist(tracked.taskId(), "REQ_1", new ChecklistUpdateRequest("COMPLETED"), "alice");
        tasks.createTask(new CreateTaskRequest("TRACKED", Map.of()), "bob");

        assertEquals(List.of(tracked.taskId(), parent.taskId()),
                tasks.listTasks("alice", null).stream().map(TaskResponse::taskId).toList());
        assertEquals(List.of(parent.taskId()),
                tasks.listTasks("alice", "PARENT").stream().map(TaskResponse::taskId).toList());
        assertEquals(List.of(), tasks.listTasks("carol", null));

        // A checklist whose service has since been removed is left out instead of failing the whole list.
        Mockito.when(catalogue.getService("PARENT")).thenThrow(new java.util.NoSuchElementException("Service not found: PARENT"));
        assertEquals(List.of(tracked.taskId()),
                tasks.listTasks("alice", null).stream().map(TaskResponse::taskId).toList());
    }

    @Test
    void calculatesProgressAndLeavesGovernmentEstimateUnavailable() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode service = mapper.readTree(twoRequirementJson("VERIFIED"));
        Mockito.when(catalogue.getService("TRACKED")).thenReturn(service);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse initial = tasks.createTask(new CreateTaskRequest("TRACKED", Map.of()), "test-user");
        assertEquals(0, initial.completedItems());
        assertEquals(2, initial.totalItems());
        assertEquals(2, initial.remainingItems());
        assertEquals(0, initial.progressPercentage());
        assertEquals("Estimate unavailable", initial.estimate().userEffortLabel());

        TaskResponse partial = tasks.updateChecklist(initial.taskId(), "REQ_1",
                new ChecklistUpdateRequest("COMPLETED"), "test-user");
        assertEquals(1, partial.completedItems());
        assertEquals(1, partial.remainingItems());
        assertEquals(50, partial.progressPercentage());

        TaskResponse complete = tasks.updateChecklist(initial.taskId(), "REQ_2",
                new ChecklistUpdateRequest("COMPLETED"), "test-user");
        assertEquals(2, complete.completedItems());
        assertEquals(0, complete.remainingItems());
        assertEquals(100, complete.progressPercentage());
        assertEquals("QUALITATIVE_ONLY", complete.estimate().governmentProcessingStatus());
    }

    @Test
    void countsRequirementsThatStillNeedReviewSoTheChecklistCanFinish() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode service = mapper.readTree(twoRequirementJson("NEEDS_REVIEW"));
        Mockito.when(catalogue.getService("TRACKED")).thenReturn(service);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse task = tasks.createTask(new CreateTaskRequest("TRACKED", Map.of()), "test-user");
        TaskResponse updated = tasks.updateChecklist(task.taskId(), "REQ_1",
                new ChecklistUpdateRequest("COMPLETED"), "test-user");
        assertEquals(1, updated.completedItems());
        assertEquals(50, updated.progressPercentage());

        TaskResponse finished = tasks.updateChecklist(task.taskId(), "REQ_2",
                new ChecklistUpdateRequest("COMPLETED"), "test-user");
        assertEquals(100, finished.progressPercentage());
        assertEquals("READY_TO_APPLY", finished.state());
    }

    @Test
    void refusesAContextThatIsNotAFewShortAnswers() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("TRACKED")).thenReturn(mapper.readTree(twoRequirementJson("VERIFIED")));
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        Map<String, Object> emptyAnswer = new java.util.HashMap<>();
        emptyAnswer.put("applicant.age", null);
        Map<String, Object> tooMany = new java.util.HashMap<>();
        for (int i = 0; i < 21; i++) tooMany.put("applicant.field" + i, i);
        List<Map<String, Object>> refused = List.of(
                emptyAnswer,
                tooMany,
                Map.of("applicant.details", Map.of("nested", "data")),
                Map.of("applicant.list", List.of("a", "b")),
                Map.of("applicant.note", "x".repeat(201)));
        for (Map<String, Object> context : refused) {
            assertThrows(IllegalArgumentException.class,
                    () -> tasks.createTask(new CreateTaskRequest("TRACKED", context), "test-user"));
        }

        TaskResponse accepted = tasks.createTask(new CreateTaskRequest("TRACKED",
                Map.of("workflow.selectedServiceRoute", "TRACKED", "applicant.age", 21, "applicant.resident", true)), "test-user");
        assertEquals(2, accepted.totalItems());
    }

    @Test
    void simultaneousOpenSubtaskClicksMakeOneSubtask() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("PARENT")).thenReturn(mapper.readTree(parentJson("REQUIRED", "VERIFIED", false)));
        Mockito.when(catalogue.getService("CHILD")).thenReturn(mapper.readTree(childJson(false)));
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));
        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(8);
        try {
            for (int round = 0; round < 20; round++) {
                String parentId = tasks.createTask(new CreateTaskRequest("PARENT", Map.of()), "test-user").taskId();
                java.util.concurrent.CountDownLatch start = new java.util.concurrent.CountDownLatch(1);
                List<java.util.concurrent.Future<String>> clicks = new java.util.ArrayList<>();
                for (int i = 0; i < 8; i++) {
                    clicks.add(pool.submit(() -> {
                        start.await();
                        return tasks.createChildTask(parentId, new CreateChildTaskRequest("REQ", null), "test-user").taskId();
                    }));
                }
                start.countDown();
                java.util.Set<String> childIds = new java.util.HashSet<>();
                for (java.util.concurrent.Future<String> click : clicks) childIds.add(click.get());
                assertEquals(1, childIds.size(), "round " + round + ": every click gets the same subtask");
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void ticksThatArriveTogetherOnOneChecklistAllSucceed() throws Exception {
        // Fast taps or two tabs: eight ticks on one checklist at the same moment, each slow to save.
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("EIGHT")).thenReturn(mapper.readTree(eightRequirementJson()));
        InMemoryTaskPersistence persistence = new InMemoryTaskPersistence(tempDir.toString()) {
            @Override
            public TaskRecord save(TaskRecord task) {
                try {
                    Thread.sleep(5);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return super.save(task);
            }
        };
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, persistence, new InMemoryWalletPersistence(tempDir.toString()));
        String taskId = tasks.createTask(new CreateTaskRequest("EIGHT", Map.of()), "test-user").taskId();

        java.util.concurrent.ExecutorService pool = java.util.concurrent.Executors.newFixedThreadPool(8);
        java.util.concurrent.CountDownLatch start = new java.util.concurrent.CountDownLatch(1);
        List<java.util.concurrent.Future<TaskResponse>> ticks = new java.util.ArrayList<>();
        for (int i = 1; i <= 8; i++) {
            String item = "REQ_" + i;
            ticks.add(pool.submit(() -> {
                start.await();
                return tasks.updateChecklist(taskId, item, new ChecklistUpdateRequest("COMPLETED"), "test-user");
            }));
        }
        start.countDown();
        try {
            for (java.util.concurrent.Future<TaskResponse> tick : ticks) tick.get(10, java.util.concurrent.TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        TaskResponse after = tasks.getTask(taskId, "test-user");
        for (int i = 1; i <= 8; i++) assertEquals("COMPLETED", after.checklistStates().get("REQ_" + i));
    }

    private String eightRequirementJson() {
        StringBuilder requirements = new StringBuilder();
        for (int i = 1; i <= 8; i++) {
            if (i > 1) requirements.append(',');
            requirements.append("{\"requirementCode\":\"REQ_").append(i).append("\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"}");
        }
        return "{\"serviceCode\":\"EIGHT\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\","
                + "\"requirements\":[" + requirements + "],\"dependencies\":[]}";
    }

    @Test
    void aTickThatCollidesWithAnotherSaveIsRetriedNotRefused() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("TRACKED")).thenReturn(mapper.readTree(twoRequirementJson("VERIFIED")));
        AtomicBoolean collide = new AtomicBoolean();
        InMemoryTaskPersistence persistence = new InMemoryTaskPersistence(tempDir.toString()) {
            @Override
            public TaskRecord save(TaskRecord task) {
                if (collide.getAndSet(false)) {
                    // Another tab ticks REQ_2 between this request reading the checklist and saving it.
                    TaskRecord current = find(task.taskId(), task.ownerId()).orElseThrow();
                    Map<String, String> states = new java.util.HashMap<>(current.checklistStates());
                    states.put("REQ_2", "COMPLETED");
                    super.save(new TaskRecord(current.taskId(), current.ownerId(), current.serviceCode(), current.serviceVersion(),
                            current.parentTaskId(), current.parentChecklistItemId(), current.rootTaskId(), current.dependencyCode(),
                            current.depth(), current.status(), current.context(), states, current.childTaskIds(), current.revision()));
                }
                return super.save(task);
            }
        };
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, persistence, new InMemoryWalletPersistence(tempDir.toString()));
        TaskResponse task = tasks.createTask(new CreateTaskRequest("TRACKED", Map.of()), "test-user");

        collide.set(true);
        TaskResponse updated = tasks.updateChecklist(task.taskId(), "REQ_1", new ChecklistUpdateRequest("COMPLETED"), "test-user");

        assertEquals("COMPLETED", updated.checklistStates().get("REQ_1"));
        assertEquals("COMPLETED", updated.checklistStates().get("REQ_2"), "the other tab's tick is kept, not overwritten");
    }

    @Test
    void inADatabaseTransactionATickLocksTheChecklistAndAClashIsNotRetried() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("TRACKED")).thenReturn(mapper.readTree(twoRequirementJson("VERIFIED")));
        AtomicInteger lockedReads = new AtomicInteger();
        AtomicInteger saves = new AtomicInteger();
        AtomicBoolean collide = new AtomicBoolean();
        InMemoryTaskPersistence persistence = new InMemoryTaskPersistence(tempDir.toString()) {
            @Override
            public java.util.Optional<TaskRecord> findForUpdate(String taskId, String ownerId) {
                lockedReads.incrementAndGet();
                return super.findForUpdate(taskId, ownerId);
            }

            @Override
            public TaskRecord save(TaskRecord task) {
                saves.incrementAndGet();
                if (collide.get()) throw new ConcurrentModificationException("Task revision is stale");
                return super.save(task);
            }
        };
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, persistence, new InMemoryWalletPersistence(tempDir.toString()));
        TaskResponse task = tasks.createTask(new CreateTaskRequest("TRACKED", Map.of()), "test-user");
        saves.set(0);
        collide.set(true);

        // A failed save marks a database transaction rollback-only, so retrying inside it would end in a 500.
        TransactionSynchronizationManager.setActualTransactionActive(true);
        try {
            assertThrows(ConcurrentModificationException.class,
                    () -> tasks.updateChecklist(task.taskId(), "REQ_1", new ChecklistUpdateRequest("COMPLETED"), "test-user"));
        } finally {
            TransactionSynchronizationManager.setActualTransactionActive(false);
        }

        assertEquals(1, saves.get(), "the clash is passed on (409), not retried");
        assertEquals(1, lockedReads.get(), "the checklist is read with a row lock");
    }

    @Test
    void countsAvailableAsDoneAndLeavesNotApplicableItemsOut() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("TRACKED")).thenReturn(mapper.readTree(twoRequirementJson("VERIFIED")));
        InMemoryTaskPersistence persistence = new InMemoryTaskPersistence(tempDir.toString());
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, persistence, new InMemoryWalletPersistence(tempDir.toString()));
        TaskResponse task = tasks.createTask(new CreateTaskRequest("TRACKED", Map.of()), "test-user");

        TaskResponse available = tasks.updateChecklist(task.taskId(), "REQ_1", new ChecklistUpdateRequest("AVAILABLE"), "test-user");
        assertEquals(1, available.completedItems());
        assertEquals(50, available.progressPercentage());
        assertEquals("PREPARING_DOCUMENTS", available.state());

        TaskResponse ready = tasks.updateChecklist(task.taskId(), "REQ_2", new ChecklistUpdateRequest("NOT_APPLICABLE"), "test-user");
        assertEquals(1, ready.totalItems());
        assertEquals(100, ready.progressPercentage());
        assertEquals("READY_TO_APPLY", ready.state());
        // The stored status follows the same rule as the percentage.
        assertEquals("READY_TO_APPLY", persistence.find(task.taskId(), "test-user").orElseThrow().status());

        // Marking everything "not applicable" leaves nothing to prepare; that is not "ready".
        TaskResponse nothingLeft = tasks.updateChecklist(task.taskId(), "REQ_1", new ChecklistUpdateRequest("NOT_APPLICABLE"), "test-user");
        assertEquals(0, nothingLeft.totalItems());
        assertEquals(0, nothingLeft.progressPercentage());
        assertEquals("PREPARING_DOCUMENTS", nothingLeft.state());
    }

    @Test
    void keepsItemsWhoseConditionWasNeverAnsweredAndDropsOnlyTheOnesRuledOut() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("ROUTED")).thenReturn(mapper.readTree(
                "{\"serviceCode\":\"ROUTED\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\",\"conditions\":["
                + "{\"conditionCode\":\"ROUTE\",\"field\":\"workflow.selectedServiceRoute\",\"operator\":\"EQUALS\",\"value\":\"ROUTED\"},"
                + "{\"conditionCode\":\"OTHER_ROUTE\",\"field\":\"workflow.selectedServiceRoute\",\"operator\":\"EQUALS\",\"value\":\"SOMETHING_ELSE\"},"
                + "{\"conditionCode\":\"COMPANY\",\"field\":\"company.memberCount\",\"operator\":\"GREATER_THAN\",\"value\":10},"
                + "{\"conditionCode\":\"ADULT\",\"field\":\"applicant.age\",\"operator\":\"GREATER_THAN\",\"value\":18}],"
                + "\"requirements\":["
                + "{\"requirementCode\":\"R_ROUTE\",\"blocking\":true,\"appliesWhen\":{\"all\":[\"ROUTE\"]}},"
                + "{\"requirementCode\":\"R_OTHER\",\"blocking\":true,\"appliesWhen\":{\"all\":[\"OTHER_ROUTE\"]}},"
                + "{\"requirementCode\":\"R_COMPANY\",\"blocking\":true,\"appliesWhen\":{\"all\":[\"ROUTE\",\"COMPANY\"]}},"
                + "{\"requirementCode\":\"R_ADULT\",\"blocking\":false,\"appliesWhen\":{\"any\":[\"ADULT\",\"OTHER_ROUTE\"]}}]}"));
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse task = tasks.createTask(
                new CreateTaskRequest("ROUTED", Map.of("workflow.selectedServiceRoute", "ROUTED")), "test-user");
        assertEquals(List.of("R_ROUTE", "R_COMPANY", "R_ADULT"), List.copyOf(task.checklistStates().keySet()));
        assertEquals(3, task.totalItems());

        tasks.updateChecklist(task.taskId(), "R_ROUTE", new ChecklistUpdateRequest("COMPLETED"), "test-user");
        tasks.updateChecklist(task.taskId(), "R_COMPANY", new ChecklistUpdateRequest("COMPLETED"), "test-user");
        TaskResponse done = tasks.updateChecklist(task.taskId(), "R_ADULT", new ChecklistUpdateRequest("AVAILABLE"), "test-user");
        assertEquals(100, done.progressPercentage());
        assertEquals("READY_TO_APPLY", done.state());
    }

    @Test
    void answersHideTheItemsTheyRuleOutAndOnlyTheServicesOwnQuestionsAreAccepted() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("ASKED")).thenReturn(mapper.readTree(
                "{\"serviceCode\":\"ASKED\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\",\"conditions\":["
                + "{\"conditionCode\":\"ROUTE\",\"field\":\"workflow.selectedServiceRoute\",\"operator\":\"EQUALS\",\"value\":\"ASKED\"},"
                + "{\"conditionCode\":\"RENEWAL\",\"field\":\"workflow.applicationType\",\"operator\":\"EQUALS\",\"value\":\"RENEWAL\"},"
                + "{\"conditionCode\":\"BPL\",\"field\":\"applicant.isBelowPovertyLine\",\"operator\":\"EQUALS\",\"value\":true},"
                + "{\"conditionCode\":\"BIG\",\"field\":\"company.memberCount\",\"operator\":\"GREATER_THAN\",\"value\":7}],"
                + "\"requirements\":["
                + "{\"requirementCode\":\"R_ALWAYS\",\"blocking\":true,\"appliesWhen\":{\"all\":[\"ROUTE\"]}},"
                + "{\"requirementCode\":\"R_OLD_LICENCE\",\"blocking\":true,\"appliesWhen\":{\"all\":[\"ROUTE\",\"RENEWAL\"]}},"
                + "{\"requirementCode\":\"R_BPL_CARD\",\"blocking\":false,\"appliesWhen\":{\"all\":[\"BPL\"]}},"
                + "{\"requirementCode\":\"R_MEMBER_LIST\",\"blocking\":false,\"appliesWhen\":{\"all\":[\"BIG\"]}}]}"));
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));
        TaskResponse task = tasks.createTask(new CreateTaskRequest("ASKED", Map.of("workflow.selectedServiceRoute", "ASKED")), "test-user");
        assertEquals(List.of("R_ALWAYS", "R_OLD_LICENCE", "R_BPL_CARD", "R_MEMBER_LIST"), List.copyOf(task.checklistStates().keySet()));
        assertEquals(Map.of(), task.answers());

        tasks.updateChecklist(task.taskId(), "R_OLD_LICENCE", new ChecklistUpdateRequest("AVAILABLE"), "test-user");
        Map<String, Object> answers = new HashMap<>();
        answers.put("workflow.applicationType", "OTHER");
        answers.put("applicant.isBelowPovertyLine", false);
        answers.put("company.memberCount", 3);
        TaskResponse answered = tasks.updateAnswers(task.taskId(), new UpdateAnswersRequest(answers), "test-user");
        assertEquals(List.of("R_ALWAYS"), List.copyOf(answered.checklistStates().keySet()));
        assertEquals(Map.of("workflow.applicationType", "OTHER", "applicant.isBelowPovertyLine", false, "company.memberCount", 3),
                answered.answers());

        // "Not sure" brings the item back, with the tick it had.
        Map<String, Object> notSure = new HashMap<>();
        notSure.put("workflow.applicationType", null);
        TaskResponse back = tasks.updateAnswers(task.taskId(), new UpdateAnswersRequest(notSure), "test-user");
        assertEquals("AVAILABLE", back.checklistStates().get("R_OLD_LICENCE"));
        assertEquals(1, back.completedItems());
        assertEquals(Map.of("applicant.isBelowPovertyLine", false, "company.memberCount", 3), back.answers());

        for (Map<String, Object> refused : List.<Map<String, Object>>of(
                Map.of("applicant.age", 30),                             // not a question this service asks
                Map.of("workflow.selectedServiceRoute", "SOMETHING"),    // chosen by the site, not answered
                Map.of("workflow.applicationType", "TATKAL"),            // not a value its rules use
                Map.of("applicant.isBelowPovertyLine", "yes"))) {        // a yes/no question needs true or false
            assertThrows(IllegalArgumentException.class,
                    () -> tasks.updateAnswers(task.taskId(), new UpdateAnswersRequest(refused), "test-user"));
        }
    }

    @Test
    void opensAListedPrerequisiteAsAChecklistOfItsOwnServiceAndRollsItUp() throws Exception {
        // GST_REGISTRATION / GST_REQ_AADHAAR -> AADHAAR_NEW_ENROLLMENT is an entry of requirement-prerequisites.json.
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        Mockito.when(catalogue.getService("GST_REGISTRATION")).thenReturn(mapper.readTree(routedJson("GST_REGISTRATION", "GST_REQ_AADHAAR", "GST_REQ_OTHER")));
        Mockito.when(catalogue.getService("AADHAAR_NEW_ENROLLMENT")).thenReturn(mapper.readTree(routedJson("AADHAAR_NEW_ENROLLMENT", "AADHAAR_REQ_FORM")));
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));
        Map<String, Object> route = Map.of("workflow.selectedServiceRoute", "GST_REGISTRATION");

        TaskResponse root = tasks.createTask(new CreateTaskRequest("GST_REGISTRATION", route), "test-user");
        TaskResponse child = tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("GST_REQ_AADHAAR", null), "test-user");
        assertEquals("AADHAAR_NEW_ENROLLMENT", child.serviceCode());
        assertEquals(1, child.totalItems());
        assertEquals(child.taskId(),
                tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("GST_REQ_AADHAAR", null), "test-user").taskId());
        // A requirement that is not on the list has no subtask, however its code is spelled.
        assertThrows(java.util.NoSuchElementException.class,
                () -> tasks.createChildTask(root.taskId(), new CreateChildTaskRequest("GST_REQ_OTHER", null), "test-user"));

        TaskResponse childDone = tasks.updateChecklist(child.taskId(), "AADHAAR_REQ_FORM", new ChecklistUpdateRequest("AVAILABLE"), "test-user");
        assertEquals("READY_TO_APPLY", childDone.state());
        TaskResponse parent = tasks.getTask(root.taskId(), "test-user");
        assertEquals("COMPLETED", parent.checklistStates().get("GST_REQ_AADHAAR"));
        assertEquals(50, parent.progressPercentage());

        // A listed prerequisite is optional help: the item can be ticked without ever opening the subtask.
        TaskResponse other = tasks.createTask(new CreateTaskRequest("GST_REGISTRATION", route), "test-user");
        tasks.updateChecklist(other.taskId(), "GST_REQ_AADHAAR", new ChecklistUpdateRequest("COMPLETED"), "test-user");
        assertEquals("READY_TO_APPLY",
                tasks.updateChecklist(other.taskId(), "GST_REQ_OTHER", new ChecklistUpdateRequest("COMPLETED"), "test-user").state());
    }

    @Test
    void handlesEmptyChecklistWithoutDivisionByZero() throws Exception {
        ServiceCatalogueService catalogue = Mockito.mock(ServiceCatalogueService.class);
        JsonNode service = mapper.readTree("{\"serviceCode\":\"EMPTY\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\",\"requirements\":[],\"processingTime\":{\"status\":\"UNAVAILABLE\"}}");
        Mockito.when(catalogue.getService("EMPTY")).thenReturn(service);
        ChecklistTaskService tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), new InMemoryWalletPersistence(tempDir.toString()));

        TaskResponse task = tasks.createTask(new CreateTaskRequest("EMPTY", Map.of()), "test-user");
        assertEquals(0, task.totalItems());
        assertEquals(0, task.remainingItems());
        assertEquals(0, task.progressPercentage());
    }

    private String parentJson(String kind, String evidence, boolean twoAlternatives) {
        String second = twoAlternatives
                ? ", {\"dependencyCode\":\"DEP_2\",\"sourceRequirementCode\":\"REQ\",\"prerequisiteServiceCode\":\"CHILD\",\"dependencyKind\":\"ALTERNATIVE\",\"evidenceStatus\":\"VERIFIED\"}"
                : "";
        return "{\"serviceCode\":\"PARENT\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\","
                + "\"conditions\":[],\"sources\":[],\"requirements\":[{\"requirementCode\":\"REQ\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"}],"
                + "\"dependencies\":[{\"dependencyCode\":\"DEP_1\",\"sourceRequirementCode\":\"REQ\",\"prerequisiteServiceCode\":\"CHILD\",\"dependencyKind\":\""
                + kind + "\",\"evidenceStatus\":\"" + evidence + "\"}" + second + "]}";
    }

    private String parentWithIndependentRequirementJson() {
        return "{\"serviceCode\":\"PARENT\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\","
                + "\"conditions\":[],\"sources\":[],\"requirements\":["
                + "{\"requirementCode\":\"REQ\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"},"
                + "{\"requirementCode\":\"OTHER_REQ\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"}],"
                + "\"dependencies\":[{\"dependencyCode\":\"DEP_1\",\"sourceRequirementCode\":\"REQ\","
                + "\"prerequisiteServiceCode\":\"CHILD\",\"dependencyKind\":\"REQUIRED\","
                + "\"evidenceStatus\":\"VERIFIED\"}]}";
    }

    private String conditionalParentJson() {
        return "{\"serviceCode\":\"PARENT\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\","
                + "\"conditions\":[{\"conditionCode\":\"ADULT\",\"field\":\"applicant.age\",\"operator\":\"GREATER_THAN\",\"value\":18}],"
                + "\"sources\":[],\"requirements\":[{\"requirementCode\":\"REQ\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"}],"
                + "\"dependencies\":[{\"dependencyCode\":\"DEP_1\",\"sourceRequirementCode\":\"REQ\",\"prerequisiteServiceCode\":\"CHILD\",\"dependencyKind\":\"CONDITIONAL\",\"conditionCode\":\"ADULT\",\"evidenceStatus\":\"VERIFIED\"}]}";
    }

    private String twoRequirementJson(String evidenceStatus) {
        return "{\"serviceCode\":\"TRACKED\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\","
                + "\"requirements\":[{\"requirementCode\":\"REQ_1\",\"blocking\":true,\"evidenceStatus\":\"" + evidenceStatus + "\"},"
                + "{\"requirementCode\":\"REQ_2\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"}],"
                + "\"dependencies\":[],\"processingTime\":{\"status\":\"QUALITATIVE_ONLY\",\"claim\":\"Near-real time description\"}}";
    }

    /** A service whose every requirement applies when the checklist's route is that service, as real content does. */
    private String routedJson(String serviceCode, String... requirementCodes) {
        StringBuilder requirements = new StringBuilder();
        for (String code : requirementCodes) {
            if (requirements.length() > 0) requirements.append(',');
            requirements.append("{\"requirementCode\":\"").append(code)
                    .append("\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\",\"appliesWhen\":{\"all\":[\"ROUTE\"]}}");
        }
        return "{\"serviceCode\":\"" + serviceCode + "\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\","
                + "\"conditions\":[{\"conditionCode\":\"ROUTE\",\"field\":\"workflow.selectedServiceRoute\",\"operator\":\"EQUALS\",\"value\":\""
                + serviceCode + "\"}],\"sources\":[],\"requirements\":[" + requirements + "]}";
    }

    private String childJson(boolean circular) {
        String dependency = circular
                ? ",\"dependencies\":[{\"dependencyCode\":\"BACK\",\"sourceRequirementCode\":\"CHILD_REQ\",\"prerequisiteServiceCode\":\"PARENT\",\"dependencyKind\":\"REQUIRED\",\"evidenceStatus\":\"VERIFIED\"}]"
                : "";
        return "{\"serviceCode\":\"CHILD\",\"status\":\"REVIEW\",\"publicationReadiness\":\"LIMITED_ROUTE_CANDIDATE\",\"conditions\":[],\"sources\":[],\"requirements\":[{\"requirementCode\":\"CHILD_REQ\",\"blocking\":true,\"evidenceStatus\":\"VERIFIED\"}]" + dependency + "}";
    }
}
