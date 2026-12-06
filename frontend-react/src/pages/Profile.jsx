import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";
import { fetchMyTasks } from "../api/services";
import { codeToName } from "../utils/serviceNames";
import { getServiceNameHi } from "../i18n/serviceNames";
import DocumentWallet from "../components/DocumentWallet";
import AboutYouForm from "../components/AboutYouForm";

export default function Profile() {
  const { user, authHeader, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [tasksError, setTasksError] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!user) {
      navigate("/auth");
      return;
    }
    document.title = `${user} — ${t("app_name")}`;
    return () => { document.title = t("app_name"); };
  }, [user, navigate]);

  useEffect(() => {
    if (!authHeader) return;
    setLoadingTasks(true);
    setTasksError(false);
    fetchMyTasks(authHeader)
      .then(mine => {
        // One row per service: the list arrives most complete first, so keep the first.
        const byService = new Map();
        for (const t of mine) {
          if (!byService.has(t.serviceCode)) byService.set(t.serviceCode, t);
        }
        setTasks([...byService.values()]);
      })
      .catch(() => setTasksError(true))
      .finally(() => setLoadingTasks(false));
  }, [authHeader, reload]);

  // Arrived from a checklist's "open your document wallet" link: go there once the list above it is drawn.
  useEffect(() => {
    if (!loadingTasks && window.location.hash === "#wallet") {
      // Instant: the site's smooth scrolling would race the scroll to the top that every new page does.
      document.getElementById("wallet")?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [loadingTasks]);

  const { lang, t } = useLanguage();

  if (!user) return null;

  const completed = tasks.filter(t => t.state === "READY_TO_APPLY").length;
  const inProgress = tasks.filter(t => t.state !== "READY_TO_APPLY" && t.progressPercentage > 0).length;
  const totalItems = tasks.reduce((sum, t) => sum + (t.totalItems || 0), 0);
  const completedItems = tasks.reduce((sum, t) => sum + (t.completedItems || 0), 0);

  function taskStatus(task) {
    const p = task.progressPercentage || 0;
    if (task.state === "READY_TO_APPLY") return { label: t("profile_completed"), cls: "profile-task-status--done" };
    if (p > 0) return { label: t("profile_in_progress"), cls: "profile-task-status--active" };
    return { label: t("status_not_reviewed"), cls: "profile-task-status--new" };
  }

  return (
    <div className="profile-page">
      <div className="shell">
        <div className="profile-card">
          <div className="profile-avatar" aria-hidden="true">
            {user.charAt(0).toUpperCase()}
          </div>
          <h2>{user}</h2>
          <p className="profile-role">{t("registered_user")}</p>

          <div className="profile-overview" role="region" aria-label="Your progress overview">
            <div className="profile-overview-card">
              <span className="number">{tasks.length}</span>
              <span className="label">{t("services_started")}</span>
            </div>
            <div className="profile-overview-card">
              <span className="number">{inProgress}</span>
              <span className="label">{t("profile_in_progress")}</span>
            </div>
            <div className="profile-overview-card">
              <span className="number">{completed}</span>
              <span className="label">{t("profile_completed")}</span>
            </div>
            <div className="profile-overview-card">
              <span className="number">{totalItems > 0 ? Math.round((completedItems / totalItems) * 100) : 0}%</span>
              <span className="label">{t("overall_progress")}</span>
            </div>
          </div>

          {totalItems > 0 && (
            <div className="profile-task-bar" style={{ marginBottom: 20 }}>
              <div
                className="profile-task-bar-fill"
                style={{ width: `${Math.min(Math.round((completedItems / totalItems) * 100), 100)}%` }}
                role="progressbar"
                aria-valuenow={Math.round((completedItems / totalItems) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t("overall_progress")}
              />
            </div>
          )}

          <div className="profile-quick-actions">
            <Link to="/#services-section" className="button button-primary">{t("explore_services")}</Link>
          </div>

          {!loadingTasks && tasks.length > 0 && (
            <div className="profile-section">
              <h3>{t("your_checklists")}</h3>
              <div className="profile-tasks">
                {tasks.map((task) => {
                  const st = taskStatus(task);
                  return (
                    <Link
                      key={task.taskId}
                      to={`/service/${(task.serviceCode || "").toLowerCase()}`}
                      className="profile-task"
                    >
                      <div className="profile-task-info">
                        <span className="profile-task-name">{lang === "hi" ? (getServiceNameHi(task.serviceCode) || codeToName(task.serviceCode)) : codeToName(task.serviceCode)}</span>
                        <span className={`profile-task-status ${st.cls}`}>{st.label}</span>
                        <span className="profile-task-progress">{task.progressPercentage || 0}%</span>
                      </div>
                      <div className="profile-task-bar">
                        <div
                          className="profile-task-bar-fill"
                          style={{ width: `${Math.min(task.progressPercentage || 0, 100)}%` }}
                        />
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {!loadingTasks && tasksError && (
            <div className="profile-section">
              <h3>{t("your_checklists")}</h3>
              <p className="profile-empty" role="alert">{t("checklists_load_error")}</p>
              <button className="button button-secondary" type="button" onClick={() => setReload(n => n + 1)}>{t("try_again")}</button>
            </div>
          )}

          {!loadingTasks && !tasksError && tasks.length === 0 && (
            <div className="profile-section">
              <h3>{t("your_checklists")}</h3>
              <p className="profile-empty">{t("no_checklists")} <Link to="/">{t("services")}</Link></p>
            </div>
          )}

          {loadingTasks && (
            <div className="profile-section">
              <p className="profile-empty">{t("loading")}</p>
            </div>
          )}

          <DocumentWallet
            onSaved={() => setReload(n => n + 1)}
            onSessionExpired={() => { signOut(); navigate("/auth", { state: { returnTo: "/profile", sessionExpired: true } }); }}
          />

          <section className="profile-section about-you" id="about-you" aria-labelledby="about-you-title">
            <h3 id="about-you-title">{t("about_title")}</h3>
            <p className="wallet-intro">{t("about_intro")}</p>
            <AboutYouForm
              allowRemove
              onSessionExpired={() => { signOut(); navigate("/auth", { state: { returnTo: "/profile", sessionExpired: true } }); }}
            />
          </section>

          <div className="profile-section">
            <h3>{t("account")}</h3>
            <div className="profile-field">
              <span className="profile-field-label">{t("profile_username")}</span>
              <span className="profile-field-value">{user}</span>
            </div>
            <div className="profile-field">
              <span className="profile-field-label">{t("checklist_items")}</span>
              <span className="profile-field-value">{completedItems} / {totalItems}</span>
            </div>
          </div>

          {isAdmin && (
            <Link to="/admin" className="button button-primary" style={{ marginBottom: "1rem", display: "inline-block" }}>
              {t("admin_dashboard")}
            </Link>
          )}

          <button
            className="button button-secondary profile-signout"
            type="button"
            onClick={() => { if (window.confirm(t("confirm_sign_out"))) { signOut(); navigate("/"); } }}
          >
            {t("sign_out")}
          </button>
        </div>
      </div>
    </div>
  );
}
