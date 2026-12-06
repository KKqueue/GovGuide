package com.govguide.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.govguide.content.ServiceContentRepository;
import com.govguide.dto.ServiceSummaryResponse;
import java.util.Iterator;
import java.util.List;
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
        // A fee counts as confirmed only when its own status (or, failing that, its evidence) says so.
        for (JsonNode fee : copy.path("fees")) {
            String status = fee.path("status").asText(fee.path("evidenceStatus").asText(""));
            if (fee.isObject() && !"VERIFIED".equals(status)) {
                ((ObjectNode) fee).put("unverified", true);
            }
        }
        return stripInternalFields(copy);
    }

    private boolean hasService(String serviceCode) {
        return contentRepository.findAll().stream()
                .anyMatch(record -> serviceCode.equals(record.path("serviceCode").asText()));
    }

    private static JsonNode stripInternalFields(JsonNode node) {
        if (node.isObject()) {
            ObjectNode obj = (ObjectNode) node;
            INTERNAL_FIELDS.forEach(obj::remove);
            Iterator<String> fieldNames = obj.fieldNames();
            while (fieldNames.hasNext()) {
                stripInternalFields(obj.get(fieldNames.next()));
            }
        } else if (node.isArray()) {
            for (JsonNode element : node) {
                stripInternalFields(element);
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
