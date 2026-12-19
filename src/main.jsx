import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/cinzel/latin-400.css";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/pinyon-script/latin-400.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/cormorant-garamond/latin-500-italic.css";
import App from "./ui/App.jsx";
import "./ui/styles.css";
import { runSelfTest } from "./core/selftest.js";

if (window.pianoMotion) window.__selftest = runSelfTest;
createRoot(document.getElementById("root")).render(<App />);
