import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, useLocation } from "react-router-dom";
import { AuthProvider } from "./hooks/useAuth";
import { LanguageProvider } from "./hooks/useLanguage";
import Header from "./components/Header";
import Footer from "./components/Footer";
import BackToTop from "./components/BackToTop";
import ScrollToTop from "./components/ScrollToTop";
import ErrorBoundary from "./components/ErrorBoundary";
import { ToastProvider } from "./components/Toast";
import InstallPrompt from "./components/InstallPrompt";
import OfflineIndicator from "./components/OfflineIndicator";

const Product = lazy(() => import("./pages/Product"));
const Services = lazy(() => import("./pages/Services"));
const ServiceDetail = lazy(() => import("./pages/ServiceDetail"));
const Auth = lazy(() => import("./pages/Auth"));
const Profile = lazy(() => import("./pages/Profile"));
const Welcome = lazy(() => import("./pages/Welcome"));
const Admin = lazy(() => import("./pages/Admin.jsx"));
const NotFound = lazy(() => import("./pages/NotFound"));

function PageFallback() {
  return <div className="loading-bar" aria-hidden="true" />;
}

const SITE_URL = "https://govguide.pages.dev";

function headTag(selector, create) {
  let tag = document.head.querySelector(selector);
  if (!tag) {
    tag = create();
    document.head.appendChild(tag);
  }
  return tag;
}

// Gives every page its own address for search engines and link previews, instead of all pages
// claiming to be the home page.
function PageAddress() {
  const { pathname } = useLocation();
  useEffect(() => {
    const address = SITE_URL + (pathname.startsWith("/service/") ? pathname.toLowerCase() : pathname);
    headTag('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" })).href = address;
    headTag('meta[property="og:url"]', () => {
      const meta = document.createElement("meta");
      meta.setAttribute("property", "og:url");
      return meta;
    }).content = address;
  }, [pathname]);
  return null;
}

export default function App({ onReady }) {
  useEffect(() => {
    if (onReady) onReady();
  }, [onReady]);

  return (
    <LanguageProvider>
    <AuthProvider>
      <ToastProvider>
      <PageAddress />
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <OfflineIndicator />
      <Header />
      <main id="main-content">
        <ErrorBoundary>
          <Suspense fallback={<PageFallback />}>
            <ScrollToTop />
            <Routes>
              <Route path="/" element={<Product />} />
              <Route path="/services" element={<Services />} />
              <Route path="/service/:code" element={<ServiceDetail />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/signin" element={<Auth tab="signin" />} />
              <Route path="/signup" element={<Auth tab="signup" />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/welcome" element={<Welcome />} />
              <Route path="/admin" element={<Admin />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
      <BackToTop />
      <InstallPrompt />
      </ToastProvider>
    </AuthProvider>
    </LanguageProvider>
  );
}
