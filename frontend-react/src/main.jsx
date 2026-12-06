import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import "./styles.css";

function dismissColdStart() {
  const el = document.getElementById("cold-start-loader");
  if (el) {
    const bar = document.getElementById("cold-bar");
    if (bar) bar.style.width = "100%";
    setTimeout(() => {
      el.style.opacity = "0";
      setTimeout(() => el.remove(), 400);
    }, 300);
  }
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <App onReady={dismissColdStart} />
    </BrowserRouter>
  </React.StrictMode>
);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    const firstVisit = !navigator.serviceWorker.controller;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (firstVisit) {
      // This page started loading services before the worker ran, so they pass it by: send the address of
      // everything it loads, what is still on its way included. The worker keeps only the public service data.
      navigator.serviceWorker.ready.then((registration) => {
        new PerformanceObserver((loaded) => {
          registration.active?.postMessage({ type: "loaded", urls: loaded.getEntries().map((entry) => entry.name) });
        }).observe({ type: "resource", buffered: true });
      }).catch(() => {});
    }
  });
}
