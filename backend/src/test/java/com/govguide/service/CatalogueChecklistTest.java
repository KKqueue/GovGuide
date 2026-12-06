package com.govguide.service;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
import com.govguide.persistence.InMemoryTaskPersistence;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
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

    @BeforeEach
    void loadPublishedContent() {
        catalogue = new ServiceCatalogueService(new ServiceContentRepository(new ObjectMapper(), "../content/services"));
        tasks = new ChecklistTaskService(catalogue, new InMemoryTaskPersistence(tempDir.toString()));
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
