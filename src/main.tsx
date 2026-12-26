import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { captureCampaign } from "./lib/campaign";
import { startSync } from "./program/sync";

// Before the router can replace the address the visitor arrived with.
captureCampaign();

createRoot(document.getElementById("root")!).render(<App />);

// Field submissions collected offline are delivered as soon as a connection
// is available — including on a cold start, when the device may have been
// offline for hours.
startSync();
