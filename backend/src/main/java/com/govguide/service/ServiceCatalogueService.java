package com.govguide.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.govguide.content.ServiceContentRepository;
import com.govguide.dto.ServiceSummaryResponse;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;
import java.util.Set;
import org.springframework.stereotype.Service;

@Service
public class ServiceCatalogueService {

    private final ServiceContentRepository contentRepository;

    public ServiceCatalogueService(ServiceContentRepository contentRepository) {
        this.contentRepository = contentRepository;
    }

    public List<ServiceSummaryResponse> listServices() {
        return contentRepository.findAll().stream().map(this::toSummary).toList();
    }

    public JsonNode getService(String serviceCode) {
        return contentRepository.findByCode(serviceCode);
    }

    private static final Set<String> INTERNAL_FIELDS = Set.of("sourceRefs", "evidenceStatus");

    public JsonNode getServiceForApi(String serviceCode) {
        JsonNode copy = getService(serviceCode).deepCopy();
        for (JsonNode requirement : copy.path("requirements")) {
            // evidenceStatus stays internal, but people should still see which checklist items
            // have not been confirmed against a source yet.
            String evidence = requirement.path("evidenceStatus").asText("");
            if (!evidence.isBlank() && !"VERIFIED".equals(evidence)) {
                ((ObjectNode) requirement).put("unverified", true);
            }
            // Tells the page which items can open a checklist for the service that issues the document.
            String prerequisite = PrerequisiteLinks.targetFor(
                    copy.path("serviceCode").asText(), requirement.path("requirementCode").asText());
            if (prerequisite != null && hasService(prerequisite)) {
                ((ObjectNode) requirement).put("prerequisiteServiceCode", prerequisite);
            }
        }
        ArrayNode path = ((ObjectNode) copy).putArray("prerequisitePath");
        for (String code : prerequisitePath(copy.path("serviceCode").asText())) {
            path.addObject().put("serviceCode", code).put("name", englishName(getService(code)));
        }
        // A fee counts as confirmed only when its own status (or, failing that, its evidence) says so.
        for (JsonNode fee : copy.path("fees")) {
            String status = fee.path("status").asText(fee.path("evidenceStatus").asText(""));
            if (fee.isObject() && !"VERIFIED".equals(status)) {
                ((ObjectNode) fee).put("unverified", true);
            }
        }
        // The states whose own place to apply, fee and office the page can show for this service.
        ArrayNode states = ((ObjectNode) copy).putArray("statesAvailable");
        contentRepository.findStates().forEach((stateCode, state) -> {
            if (state.path("services").has(serviceCode)) states.add(stateCode);
        });
        return stripInternalFields(copy, INTERNAL_FIELDS);
    }

    /**
     * What one state says about one of the services it runs. The quotes that prove each fact stay with
     * the reviewers; people get the facts and the official page each one came from.
     */
    public JsonNode getStateVersion(String serviceCode, String stateCode) {
        JsonNode state = contentRepository.findStates().get(stateCode.toUpperCase(Locale.ROOT));
        JsonNode version = state == null ? null : state.path("services").get(serviceCode);
        if (version == null) {
            throw new NoSuchElementException("No " + stateCode + " version of " + serviceCode);
        }
        ObjectNode result = JsonNodeFactory.instance.objectNode();
        result.put("serviceCode", serviceCode);
        result.put("stateCode", state.path("stateCode").asText());
        result.set("stateName", state.path("name").deepCopy());
        result.put("checkedOn", state.path("checkedOn").asText());
        result.setAll((ObjectNode) version.deepCopy());
        return stripInternalFields(result, Set.of("quote"));
    }

    /**
     * The services to go through before this one, earliest first: those issuing a document every applicant needs
     * (a required item no answer can take away), then the ones those need in turn. Documents that only some
     * applicants need stay as subtasks of their checklist items.
     */
    List<String> prerequisitePath(String serviceCode) {
        List<String> order = new ArrayList<>();
        addPrerequisites(serviceCode, new HashSet<>(Set.of(serviceCode)), order);
        return order;
    }

    private void addPrerequisites(String serviceCode, Set<String> seen, List<String> order) {
        for (String target : neededByEveryone(getService(serviceCode))) {
            if (!seen.add(target)) continue;
            addPrerequisites(target, seen, order);
            order.add(target);
        }
    }

    private Set<String> neededByEveryone(JsonNode service) {
        String serviceCode = service.path("serviceCode").asText();
        Set<String> routeConditions = new HashSet<>();
        for (JsonNode condition : service.path("conditions")) {
            if ("ROUTE_SELECTION".equals(condition.path("classification").asText())) {
                routeConditions.add(condition.path("conditionCode").asText());
            }
        }
        Set<String> targets = new LinkedHashSet<>();
        for (JsonNode requirement : service.path("requirements")) {
            if (!"MANDATORY".equals(requirement.path("kind").asText())) continue;
            // Only the route the person chose decides it, never an answer about their situation.
            boolean everyone = true;
            for (JsonNode codes : requirement.path("appliesWhen")) {
                for (JsonNode code : codes) everyone &= routeConditions.contains(code.asText());
            }
            String target = PrerequisiteLinks.targetFor(serviceCode, requirement.path("requirementCode").asText());
            if (everyone && target != null && hasService(target)) targets.add(target);
        }
        return targets;
    }

    private static String englishName(JsonNode service) {
        JsonNode name = service.path("name");
        return name.isTextual() ? name.asText() : name.path("en").asText(service.path("serviceCode").asText());
    }

    private boolean hasService(String serviceCode) {
        return contentRepository.findAll().stream()
                .anyMatch(record -> serviceCode.equals(record.path("serviceCode").asText()));
    }

    private static JsonNode stripInternalFields(JsonNode node, Set<String> fields) {
        if (node.isObject()) {
            ObjectNode obj = (ObjectNode) node;
            fields.forEach(obj::remove);
            Iterator<String> fieldNames = obj.fieldNames();
            while (fieldNames.hasNext()) {
                stripInternalFields(obj.get(fieldNames.next()), fields);
            }
        } else if (node.isArray()) {
            for (JsonNode element : node) {
                stripInternalFields(element, fields);
            }
        }
        return node;
    }

    private ServiceSummaryResponse toSummary(JsonNode record) {
        return new ServiceSummaryResponse(
                record.path("serviceCode").asText(),
                record.path("version").asInt(),
                record.path("status").asText(),
                record.path("publicationReadiness").asText(),
                record.path("name").path("en").asText(),
                record.path("authority").asText(),
                record.path("jurisdiction").asText(),
                record.path("category").asText(),
                record.path("description").path("en").asText(),
                record.path("review").path("lastVerifiedDate").asText());
    }
}
