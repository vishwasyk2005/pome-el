import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Eye, FlaskConical, ImagePlus, LockKeyhole, MoreHorizontal, ShieldCheck, ShoppingBag, Timer } from "lucide-react";
import { RequestError, api, errorText, post, storage } from "./api.js";
import { AdClock, QuestionClock } from "./telemetry.js";
import { Alert, Button, Card, Logo, Modal } from "./ui.js";
const KEY = "adlab-participant-key";
const DISCLOSURE = "AI-generated content";
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const scale = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
const answers = [["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]];
function privacyText() {
    return React.createElement(React.Fragment, null,
        React.createElement("p", null, "The study records your ratings and interactions with the ads, including time in view, menu openings, product actions and scrolling. We use a random participant code instead of your name."),
        React.createElement("p", null, "Participation is voluntary. You can use your private participant code to withdraw your records. The product buttons are simulated."));
}
export function Landing() {
    const [privacy, setPrivacy] = useState(false);
    return React.createElement("div", { className: "landing" },
        React.createElement("header", { className: "site-nav" },
            React.createElement(Logo, null),
            React.createElement("nav", null,
                React.createElement("button", { onClick: () => setPrivacy(true) }, "Privacy"),
                React.createElement("a", { className: "button button-outline", href: "#research" },
                    React.createElement(LockKeyhole, { size: 15 }),
                    " Researcher login"))),
        React.createElement("main", { className: "landing-main" },
            React.createElement("div", { className: "hero" },
                React.createElement(motion.div, { className: "hero-copy", initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 } },
                    React.createElement("div", { className: "hero-label" },
                        React.createElement(FlaskConical, { size: 16 }),
                        " PoME \u00D7 CS\u2013CD research project"),
                    React.createElement("h1", null, "How do you respond to ads online?"),
                    React.createElement("p", null, "View two product advertisements and tell us what you think. Your responses help us understand how people evaluate ads they see online."),
                    React.createElement("div", { className: "hero-actions" },
                        React.createElement("a", { href: "#study", className: "button button-primary" },
                            "Start study ",
                            React.createElement(ArrowRight, { size: 18 })),
                        React.createElement("span", null,
                            React.createElement(Timer, { size: 17 }),
                            " About 4\u20136 minutes"))),
                React.createElement(motion.div, { className: "hero-media", initial: { opacity: 0, scale: .97 }, animate: { opacity: 1, scale: 1 } },
                    React.createElement("img", { src: "/study-assets/studio-hero.jpg", alt: "A phone displaying a desk lamp advertisement beside product photo prints" }))),
            React.createElement("section", { className: "landing-details", "aria-label": "Study information" },
                React.createElement("div", null,
                    React.createElement("span", { className: "detail-icon" },
                        React.createElement(Eye, { size: 22 })),
                    React.createElement("div", null,
                        React.createElement("h2", null, "Two product ads"),
                        React.createElement("p", null, "Browse each ad at your own pace."))),
                React.createElement("div", null,
                    React.createElement("span", { className: "detail-icon" },
                        React.createElement(ShoppingBag, { size: 22 })),
                    React.createElement("div", null,
                        React.createElement("h2", null, "Short questionnaires"),
                        React.createElement("p", null, "Share your impressions after each ad."))),
                React.createElement("div", null,
                    React.createElement("span", { className: "detail-icon" },
                        React.createElement(ShieldCheck, { size: 22 })),
                    React.createElement("div", null,
                        React.createElement("h2", null, "Anonymous participation"),
                        React.createElement("p", null, "Use your study code to withdraw anytime."))))),
        React.createElement("footer", { className: "site-footer" },
            React.createElement("span", null, "AI AdLab \u00B7 Student research at RV College of Engineering"),
            React.createElement("a", { href: "#withdraw" }, "Withdraw study data")),
        privacy && React.createElement(Modal, { title: "Participant privacy", onClose: () => setPrivacy(false) }, privacyText()));
}
export function Withdraw() {
    const [key, setKey] = useState(storage.read(KEY, ""));
    const [status, setStatus] = useState("");
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);
    async function remove(event) {
        event.preventDefault();
        if (!window.confirm("Permanently delete the records associated with this study code?"))
            return;
        setBusy(true);
        setError("");
        try {
            await api("/study/session", { method: "DELETE" }, key.trim());
            if (key.trim() === storage.read(KEY, "")) {
                for (const name of Object.keys(localStorage)) {
                    if (name.startsWith("adlab-ad-") || name.startsWith("adlab-questions-") || name.startsWith("adlab-draft-"))
                        storage.remove(name);
                }
                storage.remove(KEY);
            }
            setStatus("Your study records have been deleted.");
        }
        catch (error) {
            setError(errorText(error));
        }
        finally {
            setBusy(false);
        }
    }
    return React.createElement("div", { className: "study-page" },
        React.createElement("header", { className: "site-nav" },
            React.createElement(Logo, null)),
        React.createElement("main", { className: "study-shell" },
            React.createElement(Card, { className: "study-panel" },
                React.createElement("h1", null, "Withdraw study data"),
                status ? React.createElement(Alert, null, status) : React.createElement("form", { className: "stack", onSubmit: remove },
                    React.createElement("p", null, "Enter the private code from your study session to permanently delete its interaction records and responses."),
                    React.createElement("label", null,
                        "Participant code",
                        React.createElement("input", { className: "input", value: key, onChange: event => setKey(event.target.value), required: true, autoComplete: "off" })),
                    error && React.createElement(Alert, { error: true }, error),
                    React.createElement(Button, { type: "submit", variant: "danger", disabled: busy }, busy ? "Withdrawing…" : "Delete my study data")))));
}
export function StudyPortal() {
    const [key, setKey] = useState(storage.read(KEY, ""));
    const [study, setStudy] = useState();
    const [protocol, setProtocol] = useState();
    const [mode, setMode] = useState("demo");
    const [consent, setConsent] = useState(false);
    const [eligible, setEligible] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    useEffect(() => {
        let alive = true;
        const previous = storage.read(KEY, "");
        async function load() {
            try {
                const p = await api("/protocol");
                if (alive)
                    setProtocol(p);
                if (previous) {
                    try {
                        const session = await api("/study/session", {}, previous);
                        if (alive)
                            setStudy(session);
                    }
                    catch (err) {
                        if (err instanceof RequestError && err.status === 404) {
                            if (alive) {
                                storage.remove(KEY);
                                setKey("");
                            }
                        }
                        else
                            throw err;
                    }
                }
            }
            catch (err) {
                if (alive)
                    setError(errorText(err));
            }
            finally {
                if (alive)
                    setLoading(false);
            }
        }
        void load();
        return () => { alive = false; };
    }, []);
    async function enroll(event) {
        event.preventDefault();
        setBusy(true);
        setError("");
        const participantKey = key || Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, "0")).join("");
        storage.write(KEY, participantKey);
        setKey(participantKey);
        try {
            setStudy(await api("/study/enroll", post({ mode, session_key: participantKey, eligible, consent })));
            window.scrollTo(0, 0);
        }
        catch (err) {
            setError(errorText(err));
        }
        finally {
            setBusy(false);
        }
    }
    function advance(next) {
        setStudy(next);
        window.scrollTo(0, 0);
    }
    return React.createElement("div", { className: "study-page" },
        React.createElement("header", { className: "site-nav" },
            React.createElement(Logo, null),
            React.createElement("nav", null,
                React.createElement("a", { href: "#withdraw" }, "Withdraw"))),
        React.createElement("main", { className: "study-shell" },
            loading && React.createElement(Alert, null, "Loading study\u2026"),
            !loading && error && React.createElement(Alert, { error: true }, error),
            !loading && protocol && !study && React.createElement(Card, { className: "study-panel consent-card" },
                React.createElement("span", { className: "detail-icon" },
                    React.createElement(ShieldCheck, { size: 24 })),
                React.createElement("h1", null, "Before you begin"),
                React.createElement("p", null, "You\u2019ll see two ads and give feedback on each. Read the participation information before starting."),
                React.createElement("form", { className: "stack", onSubmit: enroll },
                    React.createElement("fieldset", { className: "mode-choice" },
                        React.createElement("legend", null, "Session type"),
                        React.createElement("label", { className: mode === "demo" ? "chosen" : "" },
                            React.createElement("input", { type: "radio", name: "mode", checked: mode === "demo", onChange: () => setMode("demo") }),
                            React.createElement("span", null,
                                React.createElement("b", null, "Demo"),
                                React.createElement("small", null, "Try the participant experience. Demo responses stay out of the research dataset."))),
                        React.createElement("label", { className: mode === "research" ? "chosen" : "" },
                            React.createElement("input", { type: "radio", name: "mode", checked: mode === "research", onChange: () => setMode("research") }),
                            React.createElement("span", null,
                                React.createElement("b", null, "Research study"),
                                React.createElement("small", null, "Use this option if you were recruited for the study.")))),
                    React.createElement("div", { className: "privacy-box" }, privacyText()),
                    mode === "research" && React.createElement("label", { className: "check-line" },
                        React.createElement("input", { type: "checkbox", checked: eligible, onChange: event => setEligible(event.target.checked), required: true }),
                        " I confirm that I live in India and am aged ",
                        protocol.age[0],
                        "\u2013",
                        protocol.age[1],
                        "."),
                    React.createElement("label", { className: "check-line" },
                        React.createElement("input", { type: "checkbox", checked: consent, onChange: event => setConsent(event.target.checked), required: true }),
                        " I voluntarily agree to participate and to the interaction tracking described above."),
                    React.createElement(Button, { disabled: busy || !consent || (mode === "research" && !eligible), type: "submit" },
                        busy ? "Starting…" : "Begin study",
                        " ",
                        React.createElement(ArrowRight, { size: 17 })))),
            protocol && study?.stage === "ad" && React.createElement(Exposure, { key: study.ad.exposure_id, ad: study.ad, protocol: protocol, studyKey: key, advance: advance }),
            protocol && study?.stage === "awareness" && React.createElement(Awareness, { ads: study.ads, protocol: protocol, studyKey: key, advance: advance }),
            study?.stage === "complete" && React.createElement(Card, { className: "study-panel debrief" },
                React.createElement("span", { className: "detail-icon" },
                    React.createElement(ShieldCheck, { size: 26 })),
                React.createElement("h1", null, "Thank you for taking part."),
                React.createElement("p", null, "Your session is complete. This study compares three ways of presenting AI disclosure in ads and examines how people notice disclosures and rate trust, authenticity and purchase intention. Both product photos you saw were created with AI. The products and purchase actions were fictional."),
                React.createElement("p", null, "Save this private participant code if you might want to withdraw your data later."),
                React.createElement("output", { className: "participant-code" }, key),
                React.createElement("div", { className: "inline-actions" },
                    React.createElement("a", { className: "button button-outline", href: "#withdraw" }, "Withdraw my data"),
                    React.createElement(Button, { onClick: () => {
                            storage.remove(KEY);
                            setKey("");
                            setStudy(undefined);
                            setConsent(false);
                            setEligible(false);
                        } }, "Start another session")))));
}
function StepBar({ stage }) {
    return React.createElement("div", { className: "step-bar", "aria-label": `Study step ${stage} of 3` }, ["First ad", "Second ad", "Final questions"].map((label, i) => React.createElement("div", { className: i + 1 === stage ? "current" : i + 1 < stage ? "past" : "", key: label },
        React.createElement("span", null),
        React.createElement("p", null, label))));
}
function Exposure({ ad, protocol, studyKey, advance }) {
    const [clock] = useState(() => new AdClock(ad.exposure_id));
    const [rating, setRating] = useState(clock.hasEnded);
    const [menu, setMenu] = useState(false);
    const [popup, setPopup] = useState(null);
    const [buyChoice, setBuyChoice] = useState(false);
    const card = useRef(null);
    const menuPanel = useRef(null);
    const openPopup = (type) => {
        clock.record(type === "image" ? "image_open" : "detail_open");
        clock.cover(true);
        setPopup(type);
    };
    const closePopup = () => {
        clock.record(popup === "image" ? "image_close" : "detail_close");
        clock.cover(false);
        setPopup(null);
    };
    useEffect(() => {
        if (rating || !card.current)
            return;
        clock.start(card.current);
        return () => clock.stop();
    }, [rating, clock]);
    useEffect(() => {
        if (!menu)
            return;
        const dismiss = (event) => {
            if ((event instanceof PointerEvent && !menuPanel.current?.contains(event.target))
                || (event instanceof KeyboardEvent && event.key === "Escape")) {
                clock.record("menu_close");
                setMenu(false);
            }
        };
        document.addEventListener("pointerdown", dismiss);
        document.addEventListener("keydown", dismiss);
        return () => {
            document.removeEventListener("pointerdown", dismiss);
            document.removeEventListener("keydown", dismiss);
        };
    }, [menu, clock]);
    return React.createElement(React.Fragment, null,
        React.createElement(StepBar, { stage: ad.position }),
        rating ? React.createElement(Ratings, { ad: ad, protocol: protocol, studyKey: studyKey, clock: clock, advance: advance }) : React.createElement(React.Fragment, null,
            React.createElement("div", { className: "study-intro" },
                React.createElement("h1", null, "Browse this advertisement"),
                React.createElement("p", null, "Explore the ad as you normally would, then continue to the questions.")),
            React.createElement(Card, { className: "ad-card", ref: card },
                React.createElement("div", { className: "ad-header" },
                    React.createElement("span", { className: "brand-avatar", style: { background: ad.tone } }, ad.brand[0]),
                    React.createElement("div", null,
                        React.createElement("strong", null, ad.brand),
                        React.createElement("small", null, "Sponsored")),
                    React.createElement("div", { className: "ad-more", ref: menuPanel },
                        React.createElement(Button, { className: "icon-button", variant: "ghost", "aria-label": "Advertisement information", "aria-expanded": menu, onClick: () => {
                                clock.record(menu ? "menu_close" : "menu_open");
                                setMenu(!menu);
                            } },
                            React.createElement(MoreHorizontal, { size: 25 })),
                        menu && React.createElement("div", { className: "ad-popover" },
                            React.createElement("strong", null, "About this advertisement"),
                            React.createElement("p", null, "Sponsored product placement"),
                            ad.condition === "B" && React.createElement("p", { className: "disclosure", ref: clock.observeLabel }, DISCLOSURE)))),
                React.createElement("button", { className: "ad-picture", type: "button", onClick: () => openPopup("image"), "aria-label": "Enlarge product image" },
                    React.createElement("img", { src: ad.image, alt: ad.name }),
                    React.createElement("span", null,
                        React.createElement(ImagePlus, { size: 16 }))),
                React.createElement("div", { className: "ad-body" },
                    React.createElement("div", { className: "disclosure-slot" }, ad.condition === "A" && React.createElement("span", { className: "disclosure", ref: clock.observeLabel }, DISCLOSURE)),
                    React.createElement("div", { className: "ad-title" },
                        React.createElement("h2", null, ad.name),
                        React.createElement("strong", null, money.format(ad.price))),
                    React.createElement("p", null, ad.description),
                    React.createElement(Button, { className: "w-full", variant: "outline", onClick: () => openPopup("product") },
                        "View product ",
                        React.createElement(ArrowRight, { size: 16 })))),
            React.createElement("div", { className: "ad-next" },
                React.createElement(Button, { onClick: () => { clock.end(); setRating(true); window.scrollTo(0, 0); } },
                    "Continue to questions ",
                    React.createElement(ArrowRight, { size: 17 }))),
            popup && React.createElement(Modal, { title: ad.name, onClose: closePopup }, popup === "image" ? React.createElement("img", { className: "zoom-image", src: ad.image, alt: ad.name }) :
                React.createElement("div", { className: "stack" },
                    React.createElement("img", { className: "detail-image", src: ad.image, alt: ad.name }),
                    React.createElement("p", null, ad.description),
                    React.createElement("strong", null, money.format(ad.price)),
                    React.createElement(Button, { onClick: () => { clock.record("buy_intent"); setBuyChoice(true); } },
                        React.createElement(ShoppingBag, { size: 18 }),
                        " Simulate purchase"),
                    buyChoice && React.createElement(Alert, null, "Simulated interest recorded. No payment is required.")))));
}
function Likert({ id, text, selected, select }) {
    return React.createElement("fieldset", { className: "likert", "data-question": id },
        React.createElement("legend", null, text),
        React.createElement("div", { className: "likert-choices" }, scale.map((option, i) => React.createElement("label", { key: option, className: selected === i + 1 ? "selected" : "" },
            React.createElement("input", { type: "radio", name: id, checked: selected === i + 1, onChange: () => select(i + 1), required: true, "aria-label": option }),
            React.createElement("span", { "aria-hidden": "true" }, i + 1),
            React.createElement("small", null, option)))));
}
function Ratings({ ad, protocol, studyKey, clock, advance }) {
    const draftKey = "adlab-draft-" + ad.exposure_id;
    const [values, setValues] = useState(() => storage.read(draftKey, {}));
    const [questionClock] = useState(() => new QuestionClock(ad.exposure_id));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const box = useRef(null);
    const surveyKeys = Object.values(protocol.items).flatMap(group => group.map(([id]) => id));
    const contextKeys = ["product_familiarity", "category_interest"];
    useEffect(() => {
        if (!box.current)
            return;
        questionClock.start(box.current);
        return () => questionClock.stop();
    }, [questionClock]);
    const set = (id, n) => {
        questionClock.answered(id);
        const updated = { ...values, [id]: n };
        storage.write(draftKey, updated);
        setValues(updated);
    };
    async function save(event) {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            const reply = await api(`/study/rate/${ad.exposure_id}`, post({
                answers: Object.fromEntries(surveyKeys.map(id => [id, values[id]])),
                product_familiarity: values.product_familiarity, category_interest: values.category_interest,
                events: clock.events, ...questionClock.payload([...surveyKeys, ...contextKeys]),
            }), studyKey);
            storage.remove(draftKey);
            questionClock.clear();
            clock.clear();
            advance(reply);
        }
        catch (err) {
            setError(errorText(err));
        }
        finally {
            setBusy(false);
        }
    }
    return React.createElement(Card, { className: "study-panel rating-card" },
        React.createElement("h1", null, "Rate the advertisement"),
        React.createElement("p", null,
            "Answer based on your impression of ",
            ad.name,
            "."),
        React.createElement("form", { ref: box, onSubmit: save, className: "stack" },
            [...Object.values(protocol.items).flat(), ...contextKeys.map(k => [k, protocol.context[k]])].map(([id, text]) => React.createElement(Likert, { key: id, id: id, text: text, selected: values[id], select: n => set(id, n) })),
            error && React.createElement(Alert, { error: true }, error),
            React.createElement(Button, { type: "submit", disabled: busy },
                busy ? "Saving…" : ad.position === 1 ? "Save and view next ad" : "Save and continue",
                " ",
                React.createElement(ArrowRight, { size: 16 }))));
}
function Pick({ id, text, options, value, change }) {
    return React.createElement("fieldset", { className: "pick" },
        React.createElement("legend", null, text),
        React.createElement("div", null, options.map(([key, label]) => React.createElement("label", { key: key, className: value === key ? "selected" : "" },
            React.createElement("input", { type: "radio", name: id, checked: value === key, onChange: () => change(key), required: true }),
            " ",
            label))));
}
function Awareness({ ads, protocol, studyKey, advance }) {
    const [familiarity, setFamiliarity] = useState();
    const [values, setValues] = useState({});
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const set = (exposure, field, value) => setValues(current => {
        const entry = { ...current[exposure], [field]: value };
        if (field === "noticed" && value !== "yes")
            entry.recognition = null;
        return { ...current, [exposure]: entry };
    });
    async function finish(event) {
        event.preventDefault();
        setBusy(true);
        setError("");
        try {
            advance(await api("/study/finish", post({
                ai_familiarity: familiarity,
                awareness: Object.fromEntries(ads.map(ad => [ad.exposure_id, { recognition: null, ...values[ad.exposure_id] }])),
            }), studyKey));
        }
        catch (err) {
            setError(errorText(err));
        }
        finally {
            setBusy(false);
        }
    }
    return React.createElement(React.Fragment, null,
        React.createElement(StepBar, { stage: 3 }),
        React.createElement(Card, { className: "study-panel rating-card" },
            React.createElement("h1", null, "Final questions"),
            React.createElement("p", null, "Think back to each advertisement. Choose the answer that best matches what you remember."),
            React.createElement("form", { className: "stack", onSubmit: finish },
                ads.map(ad => React.createElement("section", { className: "awareness-ad", key: ad.exposure_id },
                    React.createElement("div", null,
                        React.createElement("img", { src: ad.image, alt: "" }),
                        React.createElement("div", null,
                            React.createElement("small", null,
                                "Advertisement ",
                                ad.position),
                            React.createElement("h2", null, ad.name))),
                    ["ai_origin", "noticed"].map(field => React.createElement(Pick, { key: field, id: ad.exposure_id + field, text: protocol.context[field], options: answers, value: values[ad.exposure_id]?.[field], change: value => set(ad.exposure_id, field, value) })),
                    values[ad.exposure_id]?.noticed === "yes" && React.createElement(Pick, { id: ad.exposure_id + "-recognition", text: protocol.context.recognition, options: [["ai", "It said AI was used"], ["other", "It said something else"], ["not_sure", "I’m not sure"]], value: values[ad.exposure_id]?.recognition, change: value => set(ad.exposure_id, "recognition", value) }))),
                React.createElement(Likert, { id: "ai_familiarity", text: protocol.context.ai_familiarity, selected: familiarity, select: setFamiliarity }),
                error && React.createElement(Alert, { error: true }, error),
                React.createElement(Button, { type: "submit", disabled: busy },
                    busy ? "Finishing…" : "Finish study",
                    " ",
                    React.createElement(ArrowRight, { size: 16 })))));
}
