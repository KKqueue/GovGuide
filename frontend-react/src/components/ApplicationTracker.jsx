import { useState } from "react";
import { createApplication, updateApplication } from "../api/services";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { useToast } from "./Toast";

// The statuses that make sense when someone first notes an application they have already made.
const FIRST_STATUSES = ["SUBMITTED", "APPOINTMENT_SCHEDULED", "ADDITIONAL_INFORMATION_REQUIRED", "UNDER_REVIEW"];
// While the application is with the office, the expected date is worth showing.
const WAITING = new Set(FIRST_STATUSES);

export function isoDate(date) {
  const pad = n => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The date reached by adding the service's official longest time to `startIso`; null when there is none. */
export function expectedBy(startIso, processingTime) {
  const max = processingTime?.maximumDuration;
  if (!startIso || !max) return null;
  const date = new Date(`${startIso}T00:00:00`);
  switch (processingTime.unit || "DAYS") {
    case "MINUTES": return date;
    case "HOURS": date.setDate(date.getDate() + Math.ceil(max / 24)); return date;
    case "DAYS": date.setDate(date.getDate() + max); return date;
    case "WEEKS": date.setDate(date.getDate() + 7 * max); return date;
    case "WORKING_DAYS":
      for (let left = max; left > 0;) {
        date.setDate(date.getDate() + 1);
        if (date.getDay() !== 0 && date.getDay() !== 6) left--;
      }
      return date;
    case "MONTHS": date.setMonth(date.getMonth() + max); return date;
    case "YEARS": date.setFullYear(date.getFullYear() + max); return date;
    default: return null;
  }
}

function formFor(application) {
  return {
    referenceNumber: application?.referenceNumber || "",
    submissionDate: application?.submissionDate || "",
    appointmentDate: application?.appointmentDate || "",
    status: application?.status || "SUBMITTED",
    trackingLink: application?.trackingLink || "",
    notes: application?.notes || "",
  };
}

/**
 * Where someone notes the application number and date after applying on the official site,
 * and sees when to expect a result. Only the signed-in person can see it.
 */
export default function ApplicationTracker({ taskId, processingTime, application, onSaved, onSessionExpired }) {
  const { authHeader } = useAuth();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [form, setForm] = useState(null); // null while not editing
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const today = isoDate(new Date());
  const formatDate = iso => new Date(`${iso}T00:00:00`)
    .toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "long", year: "numeric" });
  const statusLabel = status => t(`app_status_${status.toLowerCase()}`);
  const change = field => e => setForm(prev => ({ ...prev, [field]: e.target.value }));

  function edit() {
    setForm(formFor(application));
    setError(null);
  }

  function problem() {
    if (!form.submissionDate) return t("tracker_date_required");
    if (form.submissionDate > today) return t("tracker_date_future");
    if (form.appointmentDate && form.appointmentDate < form.submissionDate) return t("tracker_appointment_before");
    if (form.trackingLink.trim() && !/^https?:\/\/\S+$/i.test(form.trackingLink.trim())) return t("tracker_link_invalid");
    return null;
  }

  async function save(e) {
    e.preventDefault();
    const found = problem();
    if (found) {
      setError(found);
      return;
    }
    setSaving(true);
    setError(null);
    const fields = {
      status: form.status,
      referenceNumber: form.referenceNumber.trim(),
      submissionDate: form.submissionDate,
      appointmentDate: form.appointmentDate || null,
      trackingLink: form.trackingLink.trim(),
      notes: form.notes.trim(),
    };
    try {
      const saved = application
        ? await updateApplication(application.applicationId, fields, authHeader)
        : await createApplication(taskId, fields, authHeader);
      onSaved(saved);
      setForm(null);
      showToast(t("tracker_saved"), "success");
    } catch (err) {
      if (err.message.includes("401")) {
        onSessionExpired();
        return;
      }
      setError(t("tracker_save_failed"));
    } finally {
      setSaving(false);
    }
  }

  const waiting = application && WAITING.has(application.status);
  const expected = waiting ? expectedBy(application.appointmentDate || application.submissionDate, processingTime) : null;
  const late = expected && isoDate(expected) < today;
  const choices = application ? (application.allowedStatuses || [application.status]) : FIRST_STATUSES;

  return (
    <section className="tracker" aria-labelledby="tracker-title">
      <h3 id="tracker-title">{t("tracker_title")}</h3>
      {form ? (
        <form className="tracker-form" onSubmit={save} noValidate>
          <label className="tracker-field">
            <span>{t("tracker_number")}</span>
            <input type="text" value={form.referenceNumber} onChange={change("referenceNumber")} maxLength={100} autoComplete="off" />
            <small>{t("tracker_number_hint")}</small>
          </label>
          <div className="tracker-row">
            <label className="tracker-field">
              <span>{t("tracker_applied_on")}</span>
              <input type="date" value={form.submissionDate} onChange={change("submissionDate")} max={today} required />
            </label>
            <label className="tracker-field">
              <span>{t("tracker_appointment")}</span>
              <input type="date" value={form.appointmentDate} onChange={change("appointmentDate")} min={form.submissionDate || undefined} />
            </label>
          </div>
          <label className="tracker-field">
            <span>{t("tracker_status")}</span>
            <select value={form.status} onChange={change("status")}>
              {choices.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}
            </select>
          </label>
          <label className="tracker-field">
            <span>{t("tracker_link")}</span>
            <input type="url" value={form.trackingLink} onChange={change("trackingLink")} maxLength={2048} placeholder="https://" inputMode="url" />
          </label>
          <label className="tracker-field">
            <span>{t("tracker_notes")}</span>
            <textarea value={form.notes} onChange={change("notes")} maxLength={2000} rows={3} />
          </label>
          {error && <p className="tracker-error" role="alert">{error}</p>}
          <div className="tracker-buttons">
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? t("tracker_saving") : t("tracker_save")}</button>
            <button type="button" className="button button-secondary" onClick={() => setForm(null)} disabled={saving}>{t("cancel")}</button>
          </div>
          <p className="tracker-private">{t("tracker_private")}</p>
        </form>
      ) : application ? (
        <>
          <dl className="tracker-facts">
            {application.referenceNumber && (
              <div><dt>{t("tracker_number")}</dt><dd>{application.referenceNumber}</dd></div>
            )}
            {application.submissionDate && (
              <div><dt>{t("tracker_applied_on")}</dt><dd>{formatDate(application.submissionDate)}</dd></div>
            )}
            {application.appointmentDate && (
              <div><dt>{t("tracker_appointment_short")}</dt><dd>{formatDate(application.appointmentDate)}</dd></div>
            )}
            <div><dt>{t("tracker_status")}</dt><dd>{statusLabel(application.status)}</dd></div>
          </dl>
          {expected && (
            <div className={`tracker-expected${late ? " tracker-expected--late" : ""}`}>
              <p className="tracker-expected-date">{t("tracker_expected_by")} <strong>{formatDate(isoDate(expected))}</strong></p>
              <p className="tracker-note">{late ? t("tracker_overdue") : t("tracker_expected_note")}</p>
            </div>
          )}
          {waiting && !processingTime?.maximumDuration && <p className="tracker-note">{t("tracker_no_estimate")}</p>}
          {application.trackingLink && (
            <a className="tracker-link" href={application.trackingLink} target="_blank" rel="noopener noreferrer">{t("tracker_check_status")}</a>
          )}
          {application.notes && <p className="tracker-notes">{application.notes}</p>}
          <button type="button" className="button button-secondary" onClick={edit}>{t("tracker_edit")}</button>
        </>
      ) : (
        <>
          <p className="tracker-intro">{t("tracker_intro")}</p>
          <button type="button" className="button button-secondary" onClick={edit}>{t("tracker_add")}</button>
        </>
      )}
    </section>
  );
}
