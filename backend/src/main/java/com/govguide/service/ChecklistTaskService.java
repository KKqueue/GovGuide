package com.govguide.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.govguide.dto.ChecklistUpdateRequest;
import com.govguide.dto.CreateChildTaskRequest;
import com.govguide.dto.CreateTaskRequest;
import com.govguide.dto.TaskResponse;
import com.govguide.dto.UpdateAnswersRequest;
import com.govguide.persistence.TaskPersistence;
import com.govguide.persistence.TaskRecord;
import com.govguide.persistence.WalletPersistence;
import com.govguide.validation.DependencyEvaluator;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.ConcurrentModificationException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.stereotype.Service;

@Service
public class ChecklistTaskService {
    private static final String NOT_REVIEWED = "NOT_REVIEWED";
    private static final String NEEDS_VERIFICATION = "NEEDS_VERIFICATION";
    private static final String COMPLETED = "COMPLETED";
    private static final String AVAILABLE = "AVAILABLE";
    private static final String NOT_APPLICABLE = "NOT_APPLICABLE";
    private static final String SERVICE_ROUTE = "workflow.selectedServiceRoute";
    /** The answer "something else" to a question whose listed choices do not cover every case. */
    private static final String OTHER = "OTHER";
    private static final int MAX_TASK_DEPTH = 16;
    private static final int MAX_CONTEXT_ENTRIES = 20;
    private static final int MAX_CONTEXT_TEXT = 200;
    private static final int SAVE_ATTEMPTS = 5;
    /** Changes to one checklist take turns in this server; the file store has no row locks of its own. */
    private final Object[] taskLocks = java.util.stream.IntStream.range(0, 64).mapToObj(i -> new Object()).toArray();
    private final ServiceCatalogueService catalogueService;
    private final TaskPersistence persistence;
    private final WalletPersistence wallet;

    public ChecklistTaskService(ServiceCatalogueService catalogueService, TaskPersistence persistence, WalletPersistence wallet) {
        this.catalogueService = catalogueService;
        this.persistence = persistence;
        this.wallet = wallet;
    }

    @Transactional
    public TaskResponse createTask(CreateTaskRequest request, String ownerId) {
        requireShortAnswers(request.context());
        JsonNode service = catalogueService.getService(request.serviceCode());
        return createTask(request.serviceCode(), request.context(), null, null, 0, ownerId, service);
    }

    /**
     * Several clicks on "open subtask" can arrive together. They go one at a time per parent (a lock here, and
     * the parent's row lock in the database), so later clicks find and return the subtask the first one made.
     */
    @Transactional
    public TaskResponse createChildTask(String parentTaskId, CreateChildTaskRequest request, String ownerId) {
        synchronized (lockFor(parentTaskId)) {
            return createChildTaskOnce(parentTaskId, request, ownerId);
        }
    }

    private Object lockFor(String taskId) {
        return taskLocks[Math.floorMod(taskId.hashCode(), taskLocks.length)];
    }

    private TaskResponse createChildTaskOnce(String parentTaskId, CreateChildTaskRequest request, String ownerId) {
        TaskState parent = persistence.findForUpdate(parentTaskId, ownerId).map(this::fromRecord)
                .orElseThrow(() -> new NoSuchElementException("Task not found: " + parentTaskId));
        JsonNode parentService = catalogueService.getService(parent.serviceCode);
        JsonNode requirement = findRequirement(parentService, request.checklistItemId());
        List<DependencyRef> candidates = applicableDependencies(parentService, requirement, parent.context);
        if (candidates.isEmpty()) {
            DependencyRef listed = listedPrerequisite(parent.serviceCode, request.checklistItemId());
            if (listed != null) {
                candidates = List.of(listed);
            } else {
                throw new NoSuchElementException("No verified applicable prerequisite dependency for checklist item: " + request.checklistItemId());
            }
        }
        DependencyRef dependency = chooseDependency(candidates, request.dependencyCode());
        if (parent.depth + 1 > MAX_TASK_DEPTH) throw new IllegalArgumentException("Nested task depth exceeds maximum of " + MAX_TASK_DEPTH);
        if (ancestorHasService(parent, dependency.targetServiceCode())) throw new IllegalArgumentException("Circular nested task navigation is not allowed");
        String existingChildId = parent.childTaskIds.get(dependency.dependencyCode());
        if (existingChildId != null) return getTask(existingChildId, ownerId);
        JsonNode childService = catalogueService.getService(dependency.targetServiceCode());
        // The subtask is a checklist for its own service, so its route is that service, not the parent's.
        Map<String, Object> childContext = new LinkedHashMap<>(parent.context);
        childContext.put(SERVICE_ROUTE, dependency.targetServiceCode());
        TaskResponse response = createTask(dependency.targetServiceCode(), childContext, parentTaskId, request.checklistItemId(), parent.depth + 1, ownerId, childService);
        TaskState child = requireTask(response.taskId(), ownerId);
        child.dependencyCode = dependency.dependencyCode();
        save(child);
        parent.childTaskIds.put(dependency.dependencyCode(), response.taskId());
        if (NOT_REVIEWED.equals(parent.checklistStates.get(request.checklistItemId()))) parent.checklistStates.put(request.checklistItemId(), NEEDS_VERIFICATION);
        save(parent);
        // The document wallet can tick every item of a new subtask; then the item it belongs to is done too.
        if (isReady(child, childService)) completeParentRequirement(child);
        return response;
    }

    public TaskResponse getTask(String taskId, String ownerId) {
        TaskState task = requireTask(taskId, ownerId);
        return toResponse(taskId, task, catalogueService.getService(task.serviceCode));
    }

    /** The person's own checklists (not their subtasks), the most complete first. */
    public List<TaskResponse> listTasks(String ownerId, String serviceCode) {
        List<TaskResponse> tasks = new ArrayList<>();
        for (TaskRecord record : persistence.findByOwner(ownerId)) {
            if (record.parentTaskId() != null) continue;
            if (serviceCode != null && !serviceCode.equals(record.serviceCode())) continue;
            JsonNode service;
            try {
                service = catalogueService.getService(record.serviceCode());
            } catch (NoSuchElementException removedService) {
                continue;
            }
            tasks.add(toResponse(record.taskId(), fromRecord(record), service));
        }
        tasks.sort(Comparator.comparingInt(TaskResponse::progressPercentage).reversed());
        return tasks;
    }

    public TaskResponse getParentTask(String taskId, String ownerId) {
        TaskState child = requireTask(taskId, ownerId);
        if (child.parentTaskId == null) throw new NoSuchElementException("Task has no parent: " + taskId);
        return getTask(child.parentTaskId, ownerId);
    }

    /**
     * Ticks on one checklist can arrive together (fast taps, two tabs). They take turns: a lock here, and in the
     * database the checklist row is locked too. The file store refuses a save made from an out-of-date copy (a
     * subtask finishing can change its parent at the same moment), so there the checklist is read again and the
     * tick re-applied instead of failing the person's click. Inside a database transaction a refused save has
     * already doomed the transaction, so it is not retried there (the person gets a 409 and the page can try again).
     */
    @Transactional
    public TaskResponse updateChecklist(String taskId, String itemId, ChecklistUpdateRequest request, String ownerId) {
        synchronized (lockFor(taskId)) {
            return retryingStaleSaves(() -> applyChecklistUpdate(taskId, itemId, request, ownerId));
        }
    }

    /**
     * The person's answers to the service's questions. Items the answers rule out leave the checklist and come
     * back if an answer changes; ticks are kept either way. Only questions this service's rules ask are accepted,
     * with values those rules use ("OTHER" for "something else"); a null answer means "not sure".
     */
    @Transactional
    public TaskResponse updateAnswers(String taskId, UpdateAnswersRequest request, String ownerId) {
        synchronized (lockFor(taskId)) {
            return retryingStaleSaves(() -> applyAnswers(taskId, request.answers(), ownerId));
        }
    }

    /**
     * After the person updates their document wallet: in each of their checklists and subtasks, items the wallet
     * now covers and that they have not reviewed yet are ticked. Items they already chose are left as they are,
     * and removing a document unticks nothing. Returns how many items were ticked.
     */
    @Transactional
    public int applyWallet(String ownerId, Set<String> documents) {
        int ticked = 0;
        for (TaskRecord record : persistence.findByOwner(ownerId)) {
            synchronized (lockFor(record.taskId())) {
                ticked += retryingStaleSaves(() -> applyWalletTo(record.taskId(), ownerId, documents));
            }
        }
        return ticked;
    }

    private int applyWalletTo(String taskId, String ownerId, Set<String> documents) {
        TaskState task = lockTask(taskId, ownerId);
        JsonNode service;
        try {
            service = catalogueService.getService(task.serviceCode);
        } catch (NoSuchElementException removedService) {
            return 0;
        }
        int ticked = tickFromWallet(task, service, documents);
        if (ticked == 0) return 0;
        save(task);
        if (isReady(task, service)) completeParentRequirement(task);
        return ticked;
    }

    /** Marks "available" the shown, not-yet-reviewed items the wallet covers, unless they wait on a prerequisite. */
    private int tickFromWallet(TaskState task, JsonNode service, Set<String> documents) {
        if (documents.isEmpty()) return 0;
        int ticked = 0;
        for (JsonNode requirement : service.path("requirements")) {
            String code = requirement.path("requirementCode").asText();
            String document = WalletDocuments.documentFor(task.serviceCode, code);
            if (document == null || !documents.contains(document) || !NOT_REVIEWED.equals(task.checklistStates.get(code))) continue;
            if (!isRequirementApplicable(service, requirement, task.context) || !dependenciesSatisfied(task, requirement)) continue;
            task.checklistStates.put(code, AVAILABLE);
            ticked++;
        }
        return ticked;
    }

    private <T> T retryingStaleSaves(Supplier<T> change) {
        for (int attempt = 1; ; attempt++) {
            try {
                return change.get();
            } catch (ConcurrentModificationException conflict) {
                if (attempt == SAVE_ATTEMPTS || TransactionSynchronizationManager.isActualTransactionActive()) throw conflict;
            }
        }
    }

    private TaskResponse applyAnswers(String taskId, Map<String, Object> answers, String ownerId) {
        TaskState task = lockTask(taskId, ownerId);
        JsonNode service = catalogueService.getService(task.serviceCode);
        Map<String, List<JsonNode>> questions = questionsOf(service);
        Map<String, Object> context = new LinkedHashMap<>(task.context);
        answers.forEach((field, answer) -> {
            List<JsonNode> conditions = questions.get(field);
            if (conditions == null) throw new IllegalArgumentException("This checklist does not ask that question");
            if (answer == null) context.remove(field);
            else if (accepts(conditions, answer)) context.put(field, answer);
            else throw new IllegalArgumentException("That answer is not one this checklist uses");
        });
        requireShortAnswers(context);
        task.context = Map.copyOf(context);
        save(task);
        if (isReady(task, service)) completeParentRequirement(task);
        return toResponse(taskId, task, service);
    }

    /** The conditions of a service, by the field they ask about; the route is chosen by the site, not asked. */
    private static Map<String, List<JsonNode>> questionsOf(JsonNode service) {
        Map<String, List<JsonNode>> byField = new LinkedHashMap<>();
        for (JsonNode condition : service.path("conditions")) {
            String field = condition.path("field").asText("");
            if (!field.isBlank() && !SERVICE_ROUTE.equals(field)) byField.computeIfAbsent(field, f -> new ArrayList<>()).add(condition);
        }
        return byField;
    }

    private static boolean accepts(List<JsonNode> conditions, Object answer) {
        for (JsonNode condition : conditions) {
            JsonNode value = condition.path("value");
            if (answer instanceof Boolean) {
                if (value.isBoolean()) return true;
            } else if (answer instanceof Number) {
                if (Set.of("GREATER_THAN", "LESS_THAN").contains(condition.path("operator").asText())) return true;
            } else if (answer instanceof String text) {
                if (value.isTextual() && (value.asText().equals(text) || OTHER.equals(text))) return true;
                if (value.isArray()) for (JsonNode item : value) if (item.asText().equals(text) || OTHER.equals(text)) return true;
            }
        }
        return false;
    }

    private TaskResponse applyChecklistUpdate(String taskId, String itemId, ChecklistUpdateRequest request, String ownerId) {
        TaskState task = lockTask(taskId, ownerId);
        JsonNode service = catalogueService.getService(task.serviceCode);
        JsonNode requirement = findRequirement(service, itemId);
        if (isDone(request.state()) && !dependenciesSatisfied(task, requirement)) {
            throw new IllegalArgumentException("Checklist item has unresolved prerequisite dependencies: " + itemId);
        }
        task.checklistStates.put(itemId, request.state());
        save(task);
        if (isReady(task, service)) completeParentRequirement(task);
        return toResponse(taskId, task, service);
    }

    private TaskResponse createTask(String serviceCode, Map<String, Object> context, String parentTaskId, String parentChecklistItemId, int depth, String ownerId, JsonNode service) {
        String taskId = UUID.randomUUID().toString();
        Map<String, String> states = new LinkedHashMap<>();
        service.path("requirements").forEach(requirement -> states.put(requirement.path("requirementCode").asText(), NOT_REVIEWED));
        String rootTaskId = parentTaskId == null ? taskId : requireTask(parentTaskId, ownerId).rootTaskId;
        TaskState task = new TaskState(ownerId, serviceCode, parentTaskId, parentChecklistItemId, rootTaskId, context, depth, states);
        task.taskId = taskId;
        task.serviceVersion = service.path("version").asInt();
        tickFromWallet(task, service, wallet.find(ownerId));
        TaskRecord saved = persistence.save(toRecord(task));
        task.revision = saved.revision();
        return toResponse(taskId, task, service);
    }

    /** The context is a handful of short answers (a route, an age, yes/no), never nested or bulky data. */
    private static void requireShortAnswers(Map<String, Object> context) {
        if (context.size() > MAX_CONTEXT_ENTRIES) {
            throw new IllegalArgumentException("context can hold at most " + MAX_CONTEXT_ENTRIES + " answers");
        }
        context.forEach((field, answer) -> {
            boolean shortAnswer = answer instanceof Boolean || answer instanceof Number
                    || (answer instanceof String text && text.length() <= MAX_CONTEXT_TEXT);
            if (field == null || field.isBlank() || field.length() > MAX_CONTEXT_TEXT || !shortAnswer) {
                throw new IllegalArgumentException("context answers must be short text, a number or true/false");
            }
        });
    }

    private void completeParentRequirement(TaskState child) {
        if (child.parentTaskId == null || !isReady(child, catalogueService.getService(child.serviceCode))) return;
        TaskState parent = lockTask(child.parentTaskId, child.ownerId);
        JsonNode parentService = catalogueService.getService(parent.serviceCode);
        JsonNode requirement = findRequirement(parentService, child.parentChecklistItemId);
        if (dependenciesSatisfied(parent, requirement)) {
            parent.checklistStates.put(child.parentChecklistItemId, COMPLETED);
            save(parent);
            if (isReady(parent, parentService)) completeParentRequirement(parent);
        }
    }

    private boolean isReady(TaskState task, JsonNode service) {
        return progress(task, service).ready();
    }

    /**
     * The one rule behind the percentage, the "ready" state shown on the page and profile, the stored
     * status and subtask roll-up. An item counts when it applies and is not marked "not applicable";
     * it is done when marked "completed" or "available". Ready means every counted item is done.
     */
    private Progress progress(TaskState task, JsonNode service) {
        Map<String, String> shown = new LinkedHashMap<>();
        int total = 0;
        int done = 0;
        int blocking = 0;
        int blockingDone = 0;
        for (JsonNode requirement : service.path("requirements")) {
            if (!isRequirementApplicable(service, requirement, task.context)) continue;
            String code = requirement.path("requirementCode").asText();
            String state = task.checklistStates.getOrDefault(code, NOT_REVIEWED);
            shown.put(code, state);
            if (NOT_APPLICABLE.equals(state)) continue;
            boolean itemDone = isDone(state) && dependenciesSatisfied(task, requirement);
            total++;
            if (itemDone) done++;
            if (requirement.path("blocking").asBoolean(false)) {
                blocking++;
                if (itemDone) blockingDone++;
            }
        }
        return new Progress(shown, total, done, blocking, blockingDone);
    }

    private static boolean isDone(String state) {
        return COMPLETED.equals(state) || AVAILABLE.equals(state);
    }

    private record Progress(Map<String, String> shown, int total, int done, int blocking, int blockingDone) {
        boolean ready() {
            return total > 0 && done == total;
        }
    }

    private boolean dependenciesSatisfied(TaskState task, JsonNode requirement) {
        JsonNode service = catalogueService.getService(task.serviceCode);
        List<DependencyRef> dependencies = applicableDependencies(service, requirement, task.context);
        if (dependencies.isEmpty()) return true;
        boolean alternative = dependencies.stream().anyMatch(d -> "ALTERNATIVE".equals(d.kind()));
        if (alternative) return dependencies.stream().filter(d -> "ALTERNATIVE".equals(d.kind())).anyMatch(d -> childReady(task, d));
        return dependencies.stream().allMatch(d -> childReady(task, d));
    }

    private boolean childReady(TaskState parent, DependencyRef dependency) {
        String childId = parent.childTaskIds.get(dependency.dependencyCode());
        if (childId == null) return false;
        TaskState child = persistence.find(childId, parent.ownerId).map(this::fromRecord).orElse(null);
        return child != null && isReady(child, catalogueService.getService(child.serviceCode));
    }

    private List<DependencyRef> applicableDependencies(JsonNode service, JsonNode requirement, Map<String, Object> context) {
        List<DependencyRef> dependencies = new ArrayList<>();
        String requirementCode = requirement.path("requirementCode").asText();
        for (JsonNode dependency : service.path("dependencies")) {
            String source = firstText(dependency, "sourceRequirementCode", "requirementCode");
            if (!requirementCode.equals(source) || !"VERIFIED".equals(dependency.path("evidenceStatus").asText()) || !"VERIFIED".equals(requirement.path("evidenceStatus").asText())) continue;
            String conditionCode = dependency.path("conditionCode").asText(null);
            if (conditionCode != null && !conditionCode.isBlank() && !conditionMatches(service, conditionCode, context)) continue;
            String target = firstText(dependency, "prerequisiteServiceCode", "targetServiceCode");
            String code = dependency.path("dependencyCode").asText(null);
            if (target == null || code == null || code.isBlank()) continue;
            dependencies.add(new DependencyRef(code, target, dependency.path("dependencyKind").asText()));
        }
        return dependencies;
    }

    private enum Match { YES, NO, UNKNOWN }

    /** UNKNOWN when the checklist was never told the fact the condition asks about, or cannot evaluate it. */
    private Match conditionState(JsonNode service, String code, Map<String, Object> context) {
        for (JsonNode condition : service.path("conditions")) {
            if (!code.equals(condition.path("conditionCode").asText())) continue;
            String field = condition.path("field").asText();
            if (context.get(field) == null) return Match.UNKNOWN;
            try {
                boolean matches = DependencyEvaluator.evaluateCondition(
                        new DependencyEvaluator.Condition(field, condition.path("operator").asText(), jsonValue(condition.get("value"))), context);
                return matches ? Match.YES : Match.NO;
            } catch (IllegalArgumentException notEvaluable) {
                return Match.UNKNOWN;
            }
        }
        return Match.UNKNOWN;
    }

    /** Strict form used for prerequisite dependencies: they open only when the condition is known to hold. */
    private boolean conditionMatches(JsonNode service, String code, Map<String, Object> context) {
        return conditionState(service, code, context) == Match.YES;
    }

    /**
     * A requirement is left out only when the answers the checklist was given rule it out. A condition
     * nobody answered does not hide the item: the person sees it and can mark it "not applicable".
     */
    private boolean isRequirementApplicable(JsonNode service, JsonNode requirement, Map<String, Object> context) {
        JsonNode expression = requirement.path("appliesWhen");
        if (expression.isMissingNode() || expression.isNull()) return true;
        for (String type : List.of("all", "any")) {
            if (expression.has(type)) {
                JsonNode codes = expression.path(type);
                if (!codes.isArray() || codes.isEmpty()) return false;
                boolean anyRuledOut = false;
                boolean allRuledOut = true;
                for (JsonNode code : codes) {
                    if (conditionState(service, code.asText(), context) == Match.NO) anyRuledOut = true;
                    else allRuledOut = false;
                }
                return "all".equals(type) ? !anyRuledOut : !allRuledOut;
            }
        }
        return false;
    }

    private JsonNode findRequirement(JsonNode service, String itemId) {
        for (JsonNode requirement : service.path("requirements")) if (itemId.equals(requirement.path("requirementCode").asText())) return requirement;
        throw new NoSuchElementException("Checklist item not found: " + itemId);
    }

    private DependencyRef chooseDependency(List<DependencyRef> candidates, String code) {
        if (code != null && !code.isBlank()) return candidates.stream().filter(c -> code.equals(c.dependencyCode())).findFirst().orElseThrow(() -> new NoSuchElementException("Dependency not found: " + code));
        if (candidates.size() > 1) throw new IllegalArgumentException("Multiple prerequisite dependencies require a dependencyCode");
        return candidates.get(0);
    }

    private boolean ancestorHasService(TaskState task, String serviceCode) {
        TaskState current = task;
        while (current != null) {
            if (serviceCode.equals(current.serviceCode)) return true;
            current = current.parentTaskId == null ? null : requireTask(current.parentTaskId, task.ownerId);
        }
        return false;
    }

    private TaskState requireTask(String taskId, String ownerId) {
        return persistence.find(taskId, ownerId).map(this::fromRecord)
                .orElseThrow(() -> new NoSuchElementException("Task not found: " + taskId));
    }

    /** Like requireTask, but other changes to this task wait until this transaction ends (database only). */
    private TaskState lockTask(String taskId, String ownerId) {
        return persistence.findForUpdate(taskId, ownerId).map(this::fromRecord)
                .orElseThrow(() -> new NoSuchElementException("Task not found: " + taskId));
    }

    private void save(TaskState task) {
        TaskRecord saved = persistence.save(toRecord(task));
        task.revision = saved.revision();
    }

    private TaskRecord toRecord(TaskState task) {
        String state = isReady(task, catalogueService.getService(task.serviceCode)) ? "READY_TO_APPLY" : "PREPARING_DOCUMENTS";
        return new TaskRecord(task.taskId, task.ownerId, task.serviceCode, task.serviceVersion, task.parentTaskId,
                task.parentChecklistItemId, task.rootTaskId, task.dependencyCode, task.depth, state, task.context,
                task.checklistStates, task.childTaskIds, task.revision);
    }

    private TaskState fromRecord(TaskRecord record) {
        TaskState task = new TaskState(record.ownerId(), record.serviceCode(), record.parentTaskId(), record.parentChecklistItemId(),
                record.rootTaskId(), record.context(), record.depth(), new LinkedHashMap<>(record.checklistStates()));
        task.taskId = record.taskId();
        task.serviceVersion = record.serviceVersion();
        task.dependencyCode = record.dependencyCode();
        task.childTaskIds.putAll(record.childTaskIds());
        task.revision = record.revision();
        return task;
    }

    private TaskResponse toResponse(String taskId, TaskState task, JsonNode service) {
        Progress progress = progress(task, service);
        int progressPercentage = progress.total() == 0 ? 0 : (int) Math.round((progress.done() * 100.0) / progress.total());
        String state = progress.ready() ? "READY_TO_APPLY" : "PREPARING_DOCUMENTS";
        // checklistStates lists the items that apply, in the service's order, so what is shown is what is counted.
        Map<String, Object> answers = new LinkedHashMap<>(task.context);
        answers.remove(SERVICE_ROUTE);
        return new TaskResponse(taskId, task.serviceCode, service.path("status").asText(), service.path("publicationReadiness").asText(), state, progress.blockingDone(), progress.blocking(), progress.shown(), persistence.persistenceLabel(), task.parentTaskId, task.parentChecklistItemId, task.rootTaskId, Map.copyOf(task.childTaskIds), progress.done(), progress.total(), progress.total() - progress.done(), progressPercentage, estimate(service), answers);
    }

    private TaskResponse.EstimateResponse estimate(JsonNode service) {
        JsonNode processing = service.path("processingTime");
        String status = processing.path("status").asText("");
        String description = processing.path("claim").asText("");
        if (description.isBlank()) description = "No verified government processing-time information is available.";
        return new TaskResponse.EstimateResponse(
                "UNAVAILABLE",
                "Estimate unavailable",
                "No verified numeric user-effort rule is defined; government processing information is not converted into a user-effort estimate.",
                status.isBlank() ? "UNAVAILABLE" : status,
                description);
    }

    private static String firstText(JsonNode node, String... fields) {
        for (String field : fields) if (node.hasNonNull(field) && !node.path(field).asText().isBlank()) return node.path(field).asText();
        return null;
    }

    private static Object jsonValue(JsonNode value) {
        if (value == null || value.isNull()) return null;
        if (value.isArray()) { List<Object> values = new ArrayList<>(); value.forEach(item -> values.add(jsonValue(item))); return values; }
        if (value.isBoolean()) return value.booleanValue();
        if (value.isNumber()) return value.decimalValue();
        return value.asText();
    }

    /**
     * Optional subtasks: for a requirement listed in requirement-prerequisites.json, the service that issues
     * the document it asks for. Unlike a declared dependency, a listed prerequisite never blocks the item.
     */
    private DependencyRef listedPrerequisite(String serviceCode, String requirementCode) {
        String target = PrerequisiteLinks.targetFor(serviceCode, requirementCode);
        if (target == null) return null;
        try {
            catalogueService.getService(target);
        } catch (NoSuchElementException removedService) {
            return null;
        }
        return new DependencyRef("INFERRED_" + requirementCode, target, "INFERRED");
    }

    private record DependencyRef(String dependencyCode, String targetServiceCode, String kind) { }

    private static final class TaskState {
        private String taskId;
        private final String ownerId;
        private final String serviceCode;
        private final String parentTaskId;
        private final String parentChecklistItemId;
        private final String rootTaskId;
        private Map<String, Object> context;
        private final int depth;
        private int serviceVersion;
        private String dependencyCode;
        private long revision;
        private final Map<String, String> checklistStates;
        private final Map<String, String> childTaskIds = new LinkedHashMap<>();

        private TaskState(String ownerId, String serviceCode, String parentTaskId, String parentChecklistItemId, String rootTaskId, Map<String, Object> context, int depth, Map<String, String> checklistStates) {
            this.ownerId = ownerId;
            this.serviceCode = serviceCode;
            this.parentTaskId = parentTaskId;
            this.parentChecklistItemId = parentChecklistItemId;
            this.rootTaskId = rootTaskId;
            this.context = context == null ? Map.of() : Map.copyOf(context);
            this.depth = depth;
            this.checklistStates = checklistStates;
        }
    }
}
