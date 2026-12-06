package com.govguide.dto;

import java.util.List;

/**
 * @param documents      what the person has said they have
 * @param available      every document the wallet can hold, in the order to show them
 * @param itemsTicked    checklist items ticked by this change (0 when only reading)
 */
public record WalletResponse(List<String> documents, List<String> available, int itemsTicked) {
}
