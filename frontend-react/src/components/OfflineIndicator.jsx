import { useState, useEffect } from "react";
import { useLanguage } from "../hooks/useLanguage";

export default function OfflineIndicator() {
  const { t } = useLanguage();
  const [offline, setOffline] = useState(!navigator.onLine);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  if (!offline) return null;

  return (
    <div className="offline-banner" role="alert">
      {t("offline_banner")}
    </div>
  );
}
