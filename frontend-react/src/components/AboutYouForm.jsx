import { useEffect, useState } from "react";
import { deleteProfile, fetchProfile, saveProfile } from "../api/services";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { INDIAN_STATES, saveState, savedState } from "../i18n/states";
import { useToast } from "./Toast";

const AGENCY_KINDS = ["CSC", "STATE_CENTRE", "CYBER_CAFE", "CONSULTANT", "CA_LEGAL", "NGO", "OTHER"];

const EMPTY = { accountType: "INDIVIDUAL", name: "", state: "", email: "", agencyName: "", agencyKind: "", agencyUpdates: false };

function fromProfile(profile) {
  const form = { ...EMPTY };
  for (const key of Object.keys(EMPTY)) {
    if (profile[key] != null) form[key] = profile[key];
  }
  return form;
}

/**
 * Who the person is (just them, or an agency that helps others), their state and an email, all optional.
 * After sign-up it can be skipped; on the profile it can be changed or removed.
 */
export default function AboutYouForm({ onDone, onSkip, onSessionExpired, allowRemove = false }) {
  const { authHeader } = useAuth();
  const { t, lang } = useLanguage();
  const { showToast } = useToast();
  const [form, setForm] = useState(null);
  const [answered, setAnswered] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchProfile(authHeader)
      .then((profile) => {
        if (cancelled) return;
        const loaded = fromProfile(profile);
        // The state already chosen on this device fills the empty answer; a saved state is used on this device.
        if (!loaded.state) loaded.state = savedState();
        else if (!savedState()) saveState(loaded.state);
        setForm(loaded);
        setAnswered(profile.answered);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.message.includes("401")) onSessionExpired?.();
        else setLoadFailed(true);
      });
    return () => { cancelled = true; };
  }, [authHeader]);

  if (loadFailed) {
    return <p className="profile-empty" role="alert">{t("about_load_failed")}</p>;
  }
  if (!form) return <p className="profile-empty">{t("loading")}</p>;

  const agency = form.accountType === "AGENCY";
  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  function failed(err, message) {
    if (err.message.includes("401")) onSessionExpired?.();
    else setError(message);
  }

  async function save(e) {
    e.preventDefault();
    setError(null);
    if (agency && form.agencyUpdates && !form.email.trim()) {
      setError(t("about_agency_updates_needs_email"));
      return;
    }
    setBusy(true);
    try {
      const saved = await saveProfile(form, authHeader);
      if (saved.state) saveState(saved.state);
      setForm(fromProfile(saved));
      setAnswered(true);
      showToast(t("about_saved"), "success");
      onDone?.(saved);
    } catch (err) {
      failed(err, t("about_save_failed"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(t("about_remove_confirm"))) return;
    setError(null);
    setBusy(true);
    try {
      await deleteProfile(authHeader);
      setForm({ ...EMPTY, state: savedState() });
      setAnswered(false);
      showToast(t("about_removed"), "success");
    } catch (err) {
      failed(err, t("about_save_failed"));
    } finally {
      setBusy(false);
    }
  }

  const optional = <small className="about-optional">({t("about_optional")})</small>;

  return (
    <form className="about-you-form" onSubmit={save}>
      <fieldset className="about-who">
        <legend>{t("about_who")}</legend>
        <div className="about-who-choices">
          {[
            ["INDIVIDUAL", "about_individual"],
            ["AGENCY", "about_agency"],
          ].map(([value, key]) => (
            <label key={value} className="wallet-document about-choice">
              <input type="radio" name="accountType" value={value} checked={form.accountType === value} onChange={set("accountType")} />
              <span className="wallet-document-text">
                <span className="wallet-document-name">{t(key)}</span>
                <small>{t(`${key}_hint`)}</small>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="about-field">
        <span>{t("about_name")} {optional}</span>
        <input type="text" autoComplete="name" maxLength={80} value={form.name} onChange={set("name")} />
      </label>

      <label className="about-field">
        <span>{t("about_state")} {optional}</span>
        <select value={form.state} onChange={set("state")} aria-describedby="about-state-hint">
          <option value="">{t("state_choose_placeholder")}</option>
          {INDIAN_STATES.map((s) => (
            <option key={s.code} value={s.code}>{lang === "hi" ? s.hi : s.en}</option>
          ))}
        </select>
        <small id="about-state-hint" className="auth-hint">{t("about_state_hint")}</small>
      </label>

      <label className="about-field">
        <span>{t("about_email")} {optional}</span>
        <input type="email" autoComplete="email" maxLength={254} value={form.email} onChange={set("email")} aria-describedby="about-email-hint" />
        <small id="about-email-hint" className="auth-hint">{t("about_email_hint")}</small>
      </label>

      {agency && (
        <div className="about-agency">
          <label className="about-field">
            <span>{t("about_agency_name")} {optional}</span>
            <input type="text" autoComplete="organization" maxLength={120} value={form.agencyName} onChange={set("agencyName")} />
          </label>
          <label className="about-field">
            <span>{t("about_agency_kind")} {optional}</span>
            <select value={form.agencyKind} onChange={set("agencyKind")}>
              <option value="">{t("about_kind_placeholder")}</option>
              {AGENCY_KINDS.map((kind) => <option key={kind} value={kind}>{t(`about_kind_${kind}`)}</option>)}
            </select>
          </label>
          <label className="wallet-document about-updates">
            <input type="checkbox" checked={form.agencyUpdates} onChange={set("agencyUpdates")} />
            <span className="wallet-document-text"><span>{t("about_agency_updates")}</span></span>
          </label>
        </div>
      )}

      {error && <p className="wallet-error" role="alert">{error}</p>}

      <div className="about-actions">
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? t("about_saving") : onSkip ? t("about_save_continue") : t("about_save")}
        </button>
        {onSkip && (
          <button type="button" className="button button-secondary" onClick={onSkip} disabled={busy}>{t("about_skip")}</button>
        )}
        {allowRemove && answered && (
          <button type="button" className="link-button about-remove" onClick={remove} disabled={busy}>{t("about_remove")}</button>
        )}
      </div>
      <p className="wallet-private">{t("about_private")}</p>
    </form>
  );
}
