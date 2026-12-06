import { useState } from "react";
import { submitReview } from "../api/services";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { useToast } from "./Toast";

export default function ReviewModal({ serviceCode, taskId, onDone }) {
  const { authHeader } = useAuth();
  const { showToast } = useToast();
  const { t } = useLanguage();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (rating === 0 || !message.trim()) return;
    setSending(true);
    try {
      await submitReview(serviceCode, taskId, rating, message.trim(), authHeader);
      showToast(t("review_sent_toast"), "success");
      onDone();
    } catch {
      showToast(t("review_error_toast"), "error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <div className="modal-card" role="dialog" aria-label={t("review_dialog_label")}>
        <div className="modal-header">
          <h3>{t("review_title")}</h3>
        </div>
        <p className="modal-subtitle">{t("review_subtitle")}</p>
        <form onSubmit={handleSubmit}>
          <div className="star-rating" role="radiogroup" aria-label={t("review_rating_label")}>
            {[1, 2, 3, 4, 5].map(n => (
              <button
                key={n}
                type="button"
                className={`star ${n <= (hover || rating) ? "star--filled" : ""}`}
                onClick={() => setRating(n)}
                onMouseEnter={() => setHover(n)}
                onMouseLeave={() => setHover(0)}
                aria-label={`${n} ${t(n > 1 ? "review_stars" : "review_star")}`}
              >
                <svg viewBox="0 0 24 24" fill={n <= (hover || rating) ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              </button>
            ))}
          </div>
          {rating === 0 && <p className="modal-hint">{t("review_select_rating")}</p>}
          <label className="modal-label">
            {t("review_feedback_label")}
            <textarea
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder={t("review_placeholder")}
              rows={3}
              maxLength={2000}
              required
            />
          </label>
          <div className="modal-actions">
            <button type="submit" className="button button-primary" disabled={sending || rating === 0 || !message.trim()}>
              {sending ? t("review_submitting") : t("review_submit")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
