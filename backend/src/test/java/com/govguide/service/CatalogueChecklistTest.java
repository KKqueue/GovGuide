package com.govguide.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.govguide.content.ServiceContentRepository;
import com.govguide.dto.ChecklistUpdateRequest;
import com.govguide.dto.CreateChildTaskRequest;
import com.govguide.dto.CreateTaskRequest;
import com.govguide.dto.ServiceSummaryResponse;
import com.govguide.dto.TaskResponse;
import com.govguide.dto.UpdateAnswersRequest;
import com.govguide.dto.WalletRequest;
import com.govguide.dto.WalletResponse;
import com.govguide.persistence.InMemoryTaskPersistence;
import com.govguide.persistence.InMemoryWalletPersistence;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Set;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/** Runs the published content, not hand-made samples, through the checklist rules. */
class CatalogueChecklistTest {

    private static final String OWNER = "test-user";

    @TempDir
    Path tempDir;

    private ServiceCatalogueService catalogue;
    private ChecklistTaskService tasks;
    private WalletService wallet;

    @BeforeEach
    void loadPublishedContent() {
        catalogue = new ServiceCatalogueService(new ServiceContentRepository(new ObjectMapper(), "../content/services"));
        InMemoryWalletPersistence walletStore = new InMemoryWalletPersistence(tempDir.toString());
        tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()), walletStore);
        wallet = new WalletService(walletStore, tasks);
    }

    @Test
    void everyWalletItemIsAPublishedRequirement() {
        List<String> problems = new ArrayList<>();
        WalletDocuments.listed().forEach((document, services) -> services.forEach((serviceCode, codes) -> {
            JsonNode service;
            try {
                service = catalogue.getService(serviceCode);
            } catch (NoSuchElementException missing) {
                problems.add(document + ": no service " + serviceCode);
                return;
            }
            Set<String> published = new HashSet<>();
            service.path("requirements").forEach(r -> published.add(r.path("requirementCode").asText()));
            for (String code : codes) if (!published.contains(code)) problems.add(document + ": " + serviceCode + "/" + code + " is not published");
        }));
        assertEquals(List.of("AADHAAR", "PAN", "PHOTO", "ADDRESS_PROOF"), List.copyOf(WalletDocuments.documents()));
        assertTrue(problems.isEmpty(), problems.size() + " wallet items are wrong: " + problems);
    }

    /** "Get these first": every step comes after the steps it needs itself, and no two services need each other. */
    @Test
    void theGetTheseFirstPathPutsEachStepAfterTheStepsItNeeds() {
        List<String> problems = new ArrayList<>();
        int chained = 0;
        for (ServiceSummaryResponse summary : catalogue.listServices()) {
            String code = summary.serviceCode();
            List<String> path = catalogue.prerequisitePath(code);
            if (path.contains(code) || new HashSet<>(path).size() != path.size()) problems.add(code + " repeats a step: " + path);
            for (int i = 0; i < path.size(); i++) {
                List<String> needs = catalogue.prerequisitePath(path.get(i));
                if (needs.contains(code)) problems.add(code + " and " + path.get(i) + " each need the other");
                else if (!path.subList(0, i).containsAll(needs)) problems.add(code + ": " + path.get(i) + " comes before what it needs " + needs);
            }
            if (path.size() > 1) chained++;
            List<String> shown = new ArrayList<>();
            for (JsonNode step : catalogue.getServiceForApi(code).path("prerequisitePath")) {
                shown.add(step.path("serviceCode").asText());
                if (step.path("name").asText().isBlank()) problems.add(code + ": a step has no name");
            }
            if (!shown.equals(path)) problems.add(code + ": the page is sent " + shown + ", not " + path);
        }
        assertTrue(problems.isEmpty(), problems.size() + " path problems: " + problems);
        assertTrue(chained > 0, "no service needs a service that has steps of its own");
        assertTrue(catalogue.prerequisitePath("E_WAY_BILL").contains("GST_REGISTRATION"), "an e-way bill needs a GSTIN first");
    }

    @Test
    void theWalletTicksItsDocumentsInOpenAndNewChecklistsWithoutOverridingAChoice() {
        // The first two services (by code) that ask for two or more wallet documents.
        List<String> services = WalletDocuments.listed().values().stream().flatMap(s -> s.keySet().stream())
                .collect(Collectors.groupingBy(s -> s, TreeMap::new, Collectors.counting()))
                .entrySet().stream().filter(e -> e.getValue() >= 2).map(Map.Entry::getKey).limit(2).toList();
        assertEquals(2, services.size());
        String open = services.get(0);
        String later = services.get(1);

        TaskResponse before = start(open);
        List<String> openItems = walletItems(open);
        String decided = openItems.get(0);
        tasks.updateChecklist(before.taskId(), decided, new ChecklistUpdateRequest("MISSING"), OWNER);

        WalletResponse saved = wallet.update(OWNER, new WalletRequest(Set.of("AADHAAR", "PAN", "PHOTO", "ADDRESS_PROOF")));
        TaskResponse after = tasks.getTask(before.taskId(), OWNER);
        assertEquals("MISSING", after.checklistStates().get(decided), "a choice the person made is kept");
        for (String code : openItems.subList(1, openItems.size())) assertEquals("AVAILABLE", after.checklistStates().get(code), code);
        assertEquals(openItems.size() - 1, saved.itemsTicked());
        after.checklistStates().forEach((code, state) -> {
            if (!openItems.contains(code)) assertEquals("NOT_REVIEWED", state, code + " is not a wallet item");
        });

        TaskResponse fresh = start(later);
        for (String code : walletItems(later)) assertEquals("AVAILABLE", fresh.checklistStates().get(code), code);

        // Taking documents out of the wallet unticks nothing.
        assertEquals(0, wallet.update(OWNER, new WalletRequest(Set.of())).itemsTicked());
        assertEquals("AVAILABLE", tasks.getTask(fresh.taskId(), OWNER).checklistStates().get(walletItems(later).get(0)));
        assertEquals(List.of(), wallet.get(OWNER).documents());
    }

    @Test
    void theWalletRefusesDocumentsItDoesNotHold() {
        assertThrows(IllegalArgumentException.class, () -> wallet.update(OWNER, new WalletRequest(Set.of("AADHAAR", "VOTER_ID"))));
        assertEquals(List.of(), wallet.get(OWNER).documents());
        assertEquals(List.of("AADHAAR", "PAN", "PHOTO", "ADDRESS_PROOF"), wallet.get(OWNER).available());
    }

    private static List<String> walletItems(String serviceCode) {
        return WalletDocuments.listed().values().stream()
                .flatMap(s -> s.getOrDefault(serviceCode, List.of()).stream()).toList();
    }

    @Test
    void everyServiceShowsAChecklistThatCanBeFinished() {
        List<String> problems = new ArrayList<>();
        for (ServiceSummaryResponse summary : catalogue.listServices()) {
            String code = summary.serviceCode();
            TaskResponse task = start(code);
            if (task.totalItems() == 0) {
                problems.add(code + ": no checklist items");
                continue;
            }
            task = markEverythingAvailable(task);
            if (!"READY_TO_APPLY".equals(task.state()) || task.progressPercentage() != 100) {
                problems.add(code + ": stops at " + task.progressPercentage() + "% (" + task.state() + ")");
            }
        }
        assertTrue(problems.isEmpty(), problems.size() + " services cannot be finished: " + problems);
    }

    @Test
    void everyListedPrerequisiteOpensTheChecklistOfTheServiceThatIssuesIt() throws Exception {
        Map<String, Map<String, String>> listed;
        try (InputStream in = getClass().getResourceAsStream("/requirement-prerequisites.json")) {
            listed = new ObjectMapper().readValue(in, new TypeReference<>() { });
        }
        List<String> problems = new ArrayList<>();
        for (Map.Entry<String, Map<String, String>> service : listed.entrySet()) {
            TaskResponse parent = start(service.getKey());
            for (Map.Entry<String, String> prerequisite : service.getValue().entrySet()) {
                String label = service.getKey() + "/" + prerequisite.getKey() + " -> " + prerequisite.getValue();
                if (!parent.checklistStates().containsKey(prerequisite.getKey())) {
                    problems.add(label + ": not an item of the checklist");
                    continue;
                }
                TaskResponse child = tasks.createChildTask(parent.taskId(),
                        new CreateChildTaskRequest(prerequisite.getKey(), null), OWNER);
                if (!prerequisite.getValue().equals(child.serviceCode()) || child.totalItems() == 0) {
                    problems.add(label + ": opened " + child.serviceCode() + " with " + child.totalItems() + " items");
                }
                if (!prerequisite.getValue().equals(shownPrerequisite(service.getKey(), prerequisite.getKey()))) {
                    problems.add(label + ": the page is not told about it");
                }
            }
        }
        assertTrue(problems.isEmpty(), problems.size() + " listed prerequisites are broken: " + problems);
    }

    @Test
    void finishingASubtaskOfASubtaskTicksTheItemsAboveIt() {
        // E-way bill needs a GSTIN; GST registration needs Aadhaar.
        TaskResponse eWayBill = start("E_WAY_BILL");
        TaskResponse gst = tasks.createChildTask(eWayBill.taskId(), new CreateChildTaskRequest("EWB_REQ_GSTIN", null), OWNER);
        TaskResponse aadhaar = tasks.createChildTask(gst.taskId(), new CreateChildTaskRequest("GST_REQ_AADHAAR", null), OWNER);
        assertEquals("GST_REGISTRATION", gst.serviceCode());
        assertEquals("AADHAAR_NEW_ENROLLMENT", aadhaar.serviceCode());

        markEverythingAvailable(aadhaar);
        gst = tasks.getTask(gst.taskId(), OWNER);
        assertEquals("COMPLETED", gst.checklistStates().get("GST_REQ_AADHAAR"));
        assertEquals("PREPARING_DOCUMENTS", gst.state());

        markEverythingAvailable(gst);
        eWayBill = tasks.getTask(eWayBill.taskId(), OWNER);
        assertEquals("COMPLETED", eWayBill.checklistStates().get("EWB_REQ_GSTIN"));
    }

    @Test
    void marksOnlyUnconfirmedRequirementsForThePage() {
        int unverified = 0;
        for (ServiceSummaryResponse summary : catalogue.listServices()) {
            JsonNode internal = catalogue.getService(summary.serviceCode()).path("requirements");
            JsonNode shown = catalogue.getServiceForApi(summary.serviceCode()).path("requirements");
            for (int i = 0; i < internal.size(); i++) {
                String evidence = internal.get(i).path("evidenceStatus").asText("");
                boolean expected = !evidence.isBlank() && !"VERIFIED".equals(evidence);
                assertEquals(expected, shown.get(i).path("unverified").asBoolean(false),
                        summary.serviceCode() + "/" + internal.get(i).path("requirementCode").asText());
                assertTrue(shown.get(i).path("evidenceStatus").isMissingNode());
                if (expected) unverified++;
            }
        }
        assertTrue(unverified > 0, "the published content has requirements that still need review");
    }

    @Test
    void marksFeesThatHaveNotBeenConfirmed() {
        int confirmed = 0;
        int unconfirmed = 0;
        for (ServiceSummaryResponse summary : catalogue.listServices()) {
            JsonNode internal = catalogue.getService(summary.serviceCode()).path("fees");
            JsonNode shown = catalogue.getServiceForApi(summary.serviceCode()).path("fees");
            for (int i = 0; i < internal.size(); i++) {
                JsonNode fee = internal.get(i);
                boolean verified = "VERIFIED".equals(fee.has("status")
                        ? fee.path("status").asText() : fee.path("evidenceStatus").asText());
                assertEquals(!verified, shown.get(i).path("unverified").asBoolean(false),
                        summary.serviceCode() + "/" + fee.path("feeCode").asText());
                if (verified) confirmed++; else unconfirmed++;
            }
        }
        assertTrue(confirmed > 0 && unconfirmed > 0, confirmed + " confirmed, " + unconfirmed + " unconfirmed");
    }

    /**
     * The questions the website asks before a checklist (frontend-react/src/i18n/checklistQuestions.json): every
     * answer it offers must be accepted, and each question must change which items the checklist shows.
     */
    @Test
    void everyQuestionTheSiteAsksIsAcceptedAndChangesTheChecklist() throws Exception {
        JsonNode questions = new ObjectMapper().readTree(Path.of("../frontend-react/src/i18n/checklistQuestions.json").toFile());
        List<String> problems = new ArrayList<>();
        questions.fields().forEachRemaining(service -> {
            for (JsonNode question : service.getValue()) {
                String field = question.path("field").asText();
                List<Object> answers = new ArrayList<>();
                switch (question.path("type").asText()) {
                    case "yesno" -> answers.addAll(List.of(true, false));
                    case "number" -> answers.addAll(List.of(0, 1_000_000_000));
                    default -> question.path("options").forEach(option -> answers.add(option.path("value").asText()));
                }
                Set<List<String>> checklists = new HashSet<>();
                for (Object answer : answers) {
                    TaskResponse task = start(service.getKey());
                    try {
                        TaskResponse answered = tasks.updateAnswers(task.taskId(), new UpdateAnswersRequest(Map.of(field, answer)), OWNER);
                        checklists.add(List.copyOf(answered.checklistStates().keySet()));
                    } catch (IllegalArgumentException refused) {
                        problems.add(service.getKey() + " " + field + "=" + answer + " refused: " + refused.getMessage());
                    }
                }
                if (checklists.size() < 2) problems.add(service.getKey() + " " + field + ": no answer changes the checklist");
            }
        });
        assertTrue(problems.isEmpty(), problems.size() + " question problems: " + problems);
    }

    private TaskResponse markEverythingAvailable(TaskResponse task) {
        TaskResponse latest = task;
        for (Map.Entry<String, String> item : task.checklistStates().entrySet()) {
            if ("COMPLETED".equals(item.getValue())) continue;
            latest = tasks.updateChecklist(task.taskId(), item.getKey(), new ChecklistUpdateRequest("AVAILABLE"), OWNER);
        }
        return latest;
    }

    private String shownPrerequisite(String serviceCode, String requirementCode) {
        for (JsonNode requirement : catalogue.getServiceForApi(serviceCode).path("requirements")) {
            if (requirementCode.equals(requirement.path("requirementCode").asText())) {
                return requirement.path("prerequisiteServiceCode").asText(null);
            }
        }
        return null;
    }

    private TaskResponse start(String serviceCode) {
        // The same request the website sends when someone starts a checklist.
        return tasks.createTask(new CreateTaskRequest(serviceCode, Map.of("workflow.selectedServiceRoute", serviceCode)), OWNER);
    }
}
