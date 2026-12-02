import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
import { ResearchPortal } from "./research.js";
import { Landing, StudyPortal, Withdraw } from "./study.js";
function App() {
    const [route, setRoute] = useState(window.location.hash.slice(1));
    useEffect(() => {
        const change = () => { setRoute(window.location.hash.slice(1)); window.scrollTo(0, 0); };
        window.addEventListener("hashchange", change);
        return () => window.removeEventListener("hashchange", change);
    }, []);
    const page = route === "study" ? React.createElement(StudyPortal, null) : route === "research" ? React.createElement(ResearchPortal, null)
        : route === "withdraw" ? React.createElement(Withdraw, null) : React.createElement(Landing, null);
    return React.createElement(MotionConfig, { reducedMotion: "user" }, page);
}
createRoot(document.getElementById("root")).render(React.createElement(App, null));
