import { useEffect, useState } from "react";
import { updateTaskAnswers } from "../api/services";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { useToast } from "./Toast";

/** The questions one service asks. Loaded only when a checklist opens, so other pages do not carry them. */
export async function loadQuestions(serviceCode) {
  const module = await import("../i18n/checklistQuestions.json");
  return (module.default || module)[serviceCode] || [];
}

// Form values are strings; an empty one means "not sure".
const NOT_SURE = "";

function formFor(questions, answers = {}) {
  return Object.fromEntries(questions.map(q => [q.field, answers[q.field] == null ? NOT_SURE : String(answers[q.field])]));
}

function toAnswer(question, raw) {
  const text = raw.trim();
  if (text === NOT_SURE) return null;
  if (question.type === "yesno") return text === "true";
  if (question.type === "number") return Number(text);
  return text;
}

/**
 * A few questions about the person's case. Items their answers rule out leave the checklist;
 * "not sure" keeps them on it. Shown open when the checklist has just been started.
 */
export default function ChecklistQuestions({ task, askFirst, onSaved, onSessionExpired }) {
  const { authHeader } = useAuth();
  const { lang, t } = useLanguage();
  const { showToast } = useToast();
  const [questions, setQuestions] = useState([]);
  const [form, setForm] = useState(null); // null while closed
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const text = value => value?.[lang] || value?.en || "";

  useEffect(() => {
    let cancelled = false;
    loadQuestions(task.serviceCode)
      .then(found => {
        if (cancelled) return;
        setQuestions(found);
        if (askFirst && found.length) setForm(formFor(found, task.answers));
      })
      .catch(() => {}); // Without the questions the full checklist still works.
    return () => { cancelled = true; };
  }, [task.taskId, task.serviceCode]);

  if (!questions.length) return null;

  const answered = questions.filter(q => task.answers?.[q.field] != null).length;
  const change = field => e => setForm(prev => ({ ...prev, [field]: e.target.value }));
  const choicesOf = q => (q.type === "yesno"
    ? [{ value: "true", text: t("questions_yes") }, { value: "false", text: t("questions_no") }]
    : q.options.map(o => ({ value: o.value, text: text(o.label) })));

  function open() {
    setForm(formFor(questions, task.answers));
    setError(null);
  }

  async function save(e) {
    e.preventDefault();
    const answers = {};
    for (const q of questions) {
      const answer = toAnswer(q, form[q.field]);
      if (q.type === "number" && answer !== null && !(Number.isFinite(answer) && answer >= 0)) {
        setError(t("questions_number_invalid"));
        return;
      }
      answers[q.field] = answer;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await updateTaskAnswers(task.taskId, answers, authHeader);
      onSaved(updated);
      setForm(null);
      showToast(t("questions_saved").replace("{n}", Object.keys(updated.checklistStates || {}).length), "success");
    } catch (err) {
      if (err.message.includes("401")) {
        onSessionExpired();
        return;
      }
      setError(t("questions_save_failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="questions" aria-labelledby="questions-title">
      <h4 id="questions-title">{t("questions_title")}</h4>
      {form ? (
        <form className="questions-form" onSubmit={save} noValidate>
          <p className="questions-intro">{t("questions_intro")}</p>
          {questions.map((q, i) => (
            <fieldset key={q.field} className="questions-item">
              <legend id={`question-${i}`}>{text(q.question)}</legend>
              {q.help && <p className="questions-help">{text(q.help)}</p>}
              {q.type === "number" ? (
                <>
                  <div className="questions-number">
                    <input type="number" min="0" step="any" inputMode="decimal" value={form[q.field]} onChange={change(q.field)}
                      aria-labelledby={`question-${i} question-${i}-unit`} aria-describedby={`question-${i}-hint`} />
                    <span id={`question-${i}-unit`}>{text(q.unit)}</span>
                  </div>
                  <p id={`question-${i}-hint`} className="questions-help">{t("questions_number_hint")}</p>
                </>
              ) : (
                <div className="questions-options">
                  {[...choicesOf(q), { value: NOT_SURE, text: t("questions_not_sure") }].map(option => (
                    <label key={option.value || "not-sure"} className="questions-option">
                      <input type="radio" name={`question-${i}`} value={option.value}
                        checked={form[q.field] === option.value} onChange={change(q.field)} />
                      <span>{option.text}</span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          ))}
          {error && <p className="questions-error" role="alert">{error}</p>}
          <div className="questions-buttons">
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? t("questions_saving") : t("questions_save")}</button>
            <button type="button" className="button button-secondary" onClick={() => setForm(null)} disabled={saving}>
              {answered ? t("cancel") : t("questions_skip")}
            </button>
          </div>
          <p className="questions-private">{t("questions_private")}</p>
        </form>
      ) : (
        <div className="questions-summary">
          <p>{answered
            ? t("questions_answered").replace("{answered}", answered).replace("{total}", questions.length)
            : t("questions_unanswered")}</p>
          <button type="button" className="button button-secondary" onClick={open}>
            {answered ? t("questions_change") : t("questions_answer")}
          </button>
        </div>
      )}
    </section>
  );
}
