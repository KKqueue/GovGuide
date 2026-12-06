import { useEffect, useState } from "react";
import { fetchWallet, saveWallet } from "../api/services";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { useToast } from "./Toast";

/**
 * The common documents a person already has. Saving marks them ready in every checklist they have open and
 * every one they start; items they marked themselves are left alone.
 */
export default function DocumentWallet({ onSaved, onSessionExpired }) {
  const { authHeader } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [wallet, setWallet] = useState(null);
  const [chosen, setChosen] = useState(new Set());
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchWallet(authHeader)
      .then(found => {
        if (cancelled) return;
        setWallet(found);
        setChosen(new Set(found.documents));
      })
      .catch(err => {
        if (cancelled) return;
        if (err.message.includes("401")) onSessionExpired();
        else setLoadFailed(true);
      });
    return () => { cancelled = true; };
  }, [authHeader]);

  if (loadFailed) {
    return (
      <section className="profile-section wallet" id="wallet">
        <h3>{t("wallet_title")}</h3>
        <p className="profile-empty" role="alert">{t("wallet_load_failed")}</p>
      </section>
    );
  }
  // The section is there from the start, so a link to #wallet has a place to land while it loads.
  if (!wallet) {
    return (
      <section className="profile-section wallet" id="wallet" aria-labelledby="wallet-title">
        <h3 id="wallet-title">{t("wallet_title")}</h3>
        <p className="profile-empty">{t("loading")}</p>
      </section>
    );
  }

  const changed = wallet.documents.length !== chosen.size || wallet.documents.some(d => !chosen.has(d));

  function toggle(document) {
    setChosen(prev => {
      const next = new Set(prev);
      if (next.has(document)) next.delete(document); else next.add(document);
      return next;
    });
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await saveWallet(wallet.available.filter(d => chosen.has(d)), authHeader);
      setWallet(saved);
      setChosen(new Set(saved.documents));
      showToast(saved.itemsTicked > 0 ? t("wallet_saved_ticked").replace("{n}", saved.itemsTicked) : t("wallet_saved"), "success");
      onSaved?.();
    } catch (err) {
      if (err.message.includes("401")) {
        onSessionExpired();
        return;
      }
      setError(t("wallet_save_failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="profile-section wallet" id="wallet" aria-labelledby="wallet-title">
      <h3 id="wallet-title">{t("wallet_title")}</h3>
      <p className="wallet-intro">{t("wallet_intro")}</p>
      <form className="wallet-form" onSubmit={save}>
        <div className="wallet-documents" role="group" aria-labelledby="wallet-title">
          {wallet.available.map(document => {
            const key = document.toLowerCase();
            return (
              <label key={document} className="wallet-document">
                <input type="checkbox" checked={chosen.has(document)} onChange={() => toggle(document)} aria-describedby={`wallet-${key}-hint`} />
                <span className="wallet-document-text">
                  <span className="wallet-document-name">{t(`wallet_${key}`)}</span>
                  <small id={`wallet-${key}-hint`}>{t(`wallet_${key}_hint`)}</small>
                </span>
              </label>
            );
          })}
        </div>
        {error && <p className="wallet-error" role="alert">{error}</p>}
        <div>
          <button type="submit" className="button button-primary" disabled={saving || !changed}>
            {saving ? t("wallet_saving") : t("wallet_save")}
          </button>
        </div>
        <p className="wallet-private">{t("wallet_private")}</p>
      </form>
    </section>
  );
}
