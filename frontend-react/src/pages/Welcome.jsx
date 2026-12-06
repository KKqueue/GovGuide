import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AboutYouForm from "../components/AboutYouForm";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../hooks/useLanguage";

/** Straight after sign-up: a few optional questions, then on to where the person was going. */
export default function Welcome() {
  const { user, signOut } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = location.state?.returnTo || "/";
  const returnState = location.state?.returnState;

  useEffect(() => {
    if (!user) {
      navigate("/auth", { replace: true });
      return;
    }
    document.title = `${t("about_title")} — ${t("app_name")}`;
    return () => { document.title = t("app_name"); };
  }, [user, navigate]);

  if (!user) return null;

  const carryOn = () => navigate(returnTo, { replace: true, state: returnState });

  return (
    <div className="auth-page welcome-page">
      <div className="shell">
        <div className="auth-page-inner">
          <h2>{t("welcome_title").replace("{name}", user)}</h2>
          <p className="auth-page-subtitle">{t("welcome_intro")}</p>
          <AboutYouForm
            onDone={carryOn}
            onSkip={carryOn}
            onSessionExpired={() => { signOut(); navigate("/auth", { replace: true, state: { sessionExpired: true } }); }}
          />
        </div>
      </div>
    </div>
  );
}
