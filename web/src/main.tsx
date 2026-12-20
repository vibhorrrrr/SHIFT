import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { inject } from "@vercel/analytics";
import "./index.css";
import App from "./App";

// Anonymous, cookieless page-view analytics, only on the hosted demo (Vercel serves the script).
if (location.hostname.endsWith(".vercel.app")) inject({ mode: "production" });

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
