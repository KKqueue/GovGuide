import { useLanguage } from "../hooks/useLanguage";
import { useToast } from "./Toast";

/**
 * Print (or save as PDF) and share for a service page. Sharing sends the page link only,
 * never the person's own ticks.
 */
export default function ServiceActions({ title, url }) {
  const { t } = useLanguage();
  const { showToast } = useToast();

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title, text: `${title} — ${t("share_text")}`, url });
        return;
      } catch (e) {
        if (e?.name === "AbortError") return; // the person closed the share sheet
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast(t("link_copied"), "success");
    } catch {
      showToast(`${t("copy_this_link")} ${url}`, "info");
    }
  }

  return (
    <div className="service-actions">
      <button type="button" className="button button-secondary service-action" onClick={() => window.print()}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><rect x="6" y="14" width="12" height="8" /></svg>
        {t("print_checklist")}
      </button>
      <button type="button" className="button button-secondary service-action" onClick={share}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" y1="13.51" x2="15.42" y2="17.49" /><line x1="15.41" y1="6.51" x2="8.59" y2="10.49" /></svg>
        {t("share")}
      </button>
    </div>
  );
}
