import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Eye, FlaskConical, ImagePlus, LockKeyhole, MoreHorizontal, ShieldCheck, ShoppingBag, Timer } from "lucide-react";
import { type Ad, type Protocol, type Study, RequestError, api, errorText, post, storage } from "./api.js";
import { AdClock, QuestionClock } from "./telemetry.js";
import { Alert, Button, Card, Logo, Modal } from "./ui.js";

const KEY = "adlab-participant-key";
const DISCLOSURE = "AI-generated content";
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const scale = ["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"];
const answers = [["yes", "Yes"], ["no", "No"], ["not_sure", "Not sure"]];

function privacyText() {
  return <><p>The study records your ratings and interactions with the ads, including time in view, menu openings, product actions and scrolling. We use a random participant code instead of your name.</p><p>Participation is voluntary. You can use your private participant code to withdraw your records. The product buttons are simulated.</p></>;
}

export function Landing() {
  const [privacy, setPrivacy] = useState(false);
  return <div className="landing">
    <header className="site-nav"><Logo /><nav><button onClick={() => setPrivacy(true)}>Privacy</button><a className="button button-outline" href="#research"><LockKeyhole size={15} /> Researcher login</a></nav></header>
    <main className="landing-main">
      <div className="hero">
        <motion.div className="hero-copy" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <div className="hero-label"><FlaskConical size={16} /> PoME × CS–CD research project</div>
          <h1>How do you respond to ads online?</h1>
          <p>View two product advertisements and tell us what you think. Your responses help us understand how people evaluate ads they see online.</p>
          <div className="hero-actions"><a href="#study" className="button button-primary">Start study <ArrowRight size={18} /></a><span><Timer size={17} /> About 4–6 minutes</span></div>
        </motion.div>
        <motion.div className="hero-media" initial={{ opacity: 0, scale: .97 }} animate={{ opacity: 1, scale: 1 }}>
          <img src="/study-assets/studio-hero.jpg" alt="A phone displaying a desk lamp advertisement beside product photo prints" />
        </motion.div>
      </div>
      <section className="landing-details" aria-label="Study information">
        <div><span className="detail-icon"><Eye size={22} /></span><div><h2>Two product ads</h2><p>Browse each ad at your own pace.</p></div></div>
        <div><span className="detail-icon"><ShoppingBag size={22} /></span><div><h2>Short questionnaires</h2><p>Share your impressions after each ad.</p></div></div>
        <div><span className="detail-icon"><ShieldCheck size={22} /></span><div><h2>Anonymous participation</h2><p>Use your study code to withdraw anytime.</p></div></div>
      </section>
    </main>
    <footer className="site-footer"><span>AI AdLab · Student research at RV College of Engineering</span><a href="#withdraw">Withdraw study data</a></footer>
    {privacy && <Modal title="Participant privacy" onClose={() => setPrivacy(false)}>{privacyText()}</Modal>}
  </div>;
}

export function Withdraw() {
  const [key, setKey] = useState(storage.read(KEY, ""));
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function remove(event: React.FormEvent) {
    event.preventDefault();
    if (!window.confirm("Permanently delete the records associated with this study code?")) return;
    setBusy(true); setError("");
    try {
      await api("/study/session", { method: "DELETE" }, key.trim());
      if (key.trim() === storage.read(KEY, "")) {
        for (const name of Object.keys(localStorage)) {
          if (name.startsWith("adlab-ad-") || name.startsWith("adlab-questions-") || name.startsWith("adlab-draft-")) storage.remove(name);
        }
        storage.remove(KEY);
      }
      setStatus("Your study records have been deleted.");
    } catch (error) { setError(errorText(error)); }
    finally { setBusy(false); }
  }
  return <div className="study-page"><header className="site-nav"><Logo /></header><main className="study-shell">
    <Card className="study-panel"><h1>Withdraw study data</h1>
      {status ? <Alert>{status}</Alert> : <form className="stack" onSubmit={remove}>
        <p>Enter the private code from your study session to permanently delete its interaction records and responses.</p>
        <label>Participant code<input className="input" value={key} onChange={event => setKey(event.target.value)} required autoComplete="off" /></label>
        {error && <Alert error>{error}</Alert>}<Button type="submit" variant="danger" disabled={busy}>{busy ? "Withdrawing…" : "Delete my study data"}</Button>
      </form>}
    </Card>
  </main></div>;
}

export function StudyPortal() {
  const [key, setKey] = useState(storage.read(KEY, ""));
  const [study, setStudy] = useState<Study>();
  const [protocol, setProtocol] = useState<Protocol>();
  const [mode, setMode] = useState<"research" | "demo">("demo");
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
        const p = await api<Protocol>("/protocol");
        if (alive) setProtocol(p);
        if (previous) {
          try {
            const session = await api<Study>("/study/session", {}, previous);
            if (alive) setStudy(session);
          } catch (err) {
            if (err instanceof RequestError && err.status === 404) {
              if (alive) { storage.remove(KEY); setKey(""); }
            } else throw err;
          }
        }
      } catch (err) { if (alive) setError(errorText(err)); }
      finally { if (alive) setLoading(false); }
    }
    void load();
    return () => { alive = false; };
  }, []);

  async function enroll(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    const participantKey = key || Array.from(crypto.getRandomValues(new Uint8Array(32)), x => x.toString(16).padStart(2, "0")).join("");
    storage.write(KEY, participantKey);
    setKey(participantKey);
    try {
      setStudy(await api<Study>("/study/enroll", post({ mode, session_key: participantKey, eligible, consent })));
      window.scrollTo(0, 0);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }

  function advance(next: Study) {
    setStudy(next);
    window.scrollTo(0, 0);
  }

  return <div className="study-page">
    <header className="site-nav"><Logo /><nav><a href="#withdraw">Withdraw</a></nav></header>
    <main className="study-shell">
      {loading && <Alert>Loading study…</Alert>}
      {!loading && error && <Alert error>{error}</Alert>}
      {!loading && protocol && !study && <Card className="study-panel consent-card">
        <span className="detail-icon"><ShieldCheck size={24} /></span><h1>Before you begin</h1>
        <p>You’ll see two ads and give feedback on each. Read the participation information before starting.</p>
        <form className="stack" onSubmit={enroll}>
          <fieldset className="mode-choice"><legend>Session type</legend>
            <label className={mode === "demo" ? "chosen" : ""}><input type="radio" name="mode" checked={mode === "demo"} onChange={() => setMode("demo")} /><span><b>Demo</b><small>Try the participant experience. Demo responses stay out of the research dataset.</small></span></label>
            <label className={mode === "research" ? "chosen" : ""}><input type="radio" name="mode" checked={mode === "research"} onChange={() => setMode("research")} /><span><b>Research study</b><small>Use this option if you were recruited for the study.</small></span></label>
          </fieldset>
          <div className="privacy-box">{privacyText()}</div>
          {mode === "research" && <label className="check-line"><input type="checkbox" checked={eligible} onChange={event => setEligible(event.target.checked)} required /> I confirm that I live in India and am aged {protocol.age[0]}–{protocol.age[1]}.</label>}
          <label className="check-line"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} required /> I voluntarily agree to participate and to the interaction tracking described above.</label>
          <Button disabled={busy || !consent || (mode === "research" && !eligible)} type="submit">{busy ? "Starting…" : "Begin study"} <ArrowRight size={17} /></Button>
        </form>
      </Card>}
      {protocol && study?.stage === "ad" && <Exposure key={study.ad.exposure_id} ad={study.ad} protocol={protocol} studyKey={key} advance={advance} />}
      {protocol && study?.stage === "awareness" && <Awareness ads={study.ads} protocol={protocol} studyKey={key} advance={advance} />}
      {study?.stage === "complete" && <Card className="study-panel debrief">
        <span className="detail-icon"><ShieldCheck size={26} /></span><h1>Thank you for taking part.</h1>
        <p>Your session is complete. This study compares three ways of presenting AI disclosure in ads and examines how people notice disclosures and rate trust, authenticity and purchase intention. Both product photos you saw were created with AI. The products and purchase actions were fictional.</p>
        <p>Save this private participant code if you might want to withdraw your data later.</p>
        <output className="participant-code">{key}</output>
        <div className="inline-actions"><a className="button button-outline" href="#withdraw">Withdraw my data</a><Button onClick={() => {
          storage.remove(KEY); setKey(""); setStudy(undefined); setConsent(false); setEligible(false);
        }}>Start another session</Button></div>
      </Card>}
    </main>
  </div>;
}

function StepBar({ stage }: { stage: 1 | 2 | 3 }) {
  return <div className="step-bar" aria-label={`Study step ${stage} of 3`}>{["First ad", "Second ad", "Final questions"].map((label, i) =>
    <div className={i + 1 === stage ? "current" : i + 1 < stage ? "past" : ""} key={label}><span /><p>{label}</p></div>
  )}</div>;
}

function Exposure({ ad, protocol, studyKey, advance }: { ad: Ad; protocol: Protocol; studyKey: string; advance: (s: Study) => void }) {
  const [clock] = useState(() => new AdClock(ad.exposure_id));
  const [rating, setRating] = useState(clock.hasEnded);
  const [menu, setMenu] = useState(false);
  const [popup, setPopup] = useState<"image" | "product" | null>(null);
  const [buyChoice, setBuyChoice] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const menuPanel = useRef<HTMLDivElement>(null);
  const openPopup = (type: "image" | "product") => {
    clock.record(type === "image" ? "image_open" : "detail_open");
    clock.cover(true); setPopup(type);
  };
  const closePopup = () => {
    clock.record(popup === "image" ? "image_close" : "detail_close");
    clock.cover(false); setPopup(null);
  };
  useEffect(() => {
    if (rating || !card.current) return;
    clock.start(card.current);
    return () => clock.stop();
  }, [rating, clock]);
  useEffect(() => {
    if (!menu) return;
    const dismiss = (event: PointerEvent | KeyboardEvent) => {
      if ((event instanceof PointerEvent && !menuPanel.current?.contains(event.target as Node))
          || (event instanceof KeyboardEvent && event.key === "Escape")) {
        clock.record("menu_close"); setMenu(false);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [menu, clock]);

  return <><StepBar stage={ad.position} />
    {rating ? <Ratings ad={ad} protocol={protocol} studyKey={studyKey} clock={clock} advance={advance} /> : <>
      <div className="study-intro"><h1>Browse this advertisement</h1><p>Explore the ad as you normally would, then continue to the questions.</p></div>
      <Card className="ad-card" ref={card}>
        <div className="ad-header"><span className="brand-avatar" style={{ background: ad.tone }}>{ad.brand[0]}</span><div><strong>{ad.brand}</strong><small>Sponsored</small></div>
          <div className="ad-more" ref={menuPanel}>
            <Button className="icon-button" variant="ghost" aria-label="Advertisement information" aria-expanded={menu} onClick={() => {
              clock.record(menu ? "menu_close" : "menu_open"); setMenu(!menu);
            }}><MoreHorizontal size={25} /></Button>
            {menu && <div className="ad-popover"><strong>About this advertisement</strong><p>Sponsored product placement</p>
              {ad.condition === "B" && <p className="disclosure" ref={clock.observeLabel}>{DISCLOSURE}</p>}</div>}
          </div>
        </div>
        <button className="ad-picture" type="button" onClick={() => openPopup("image")} aria-label="Enlarge product image">
          <img src={ad.image} alt={ad.name} /><span><ImagePlus size={16} /></span>
        </button>
        <div className="ad-body">
          <div className="disclosure-slot">{ad.condition === "A" && <span className="disclosure" ref={clock.observeLabel}>{DISCLOSURE}</span>}</div>
          <div className="ad-title"><h2>{ad.name}</h2><strong>{money.format(ad.price)}</strong></div>
          <p>{ad.description}</p>
          <Button className="w-full" variant="outline" onClick={() => openPopup("product")}>View product <ArrowRight size={16} /></Button>
        </div>
      </Card>
      <div className="ad-next"><Button onClick={() => { clock.end(); setRating(true); window.scrollTo(0, 0); }}>Continue to questions <ArrowRight size={17} /></Button></div>
      {popup && <Modal title={ad.name} onClose={closePopup}>
        {popup === "image" ? <img className="zoom-image" src={ad.image} alt={ad.name} /> :
          <div className="stack"><img className="detail-image" src={ad.image} alt={ad.name} /><p>{ad.description}</p><strong>{money.format(ad.price)}</strong>
            <Button onClick={() => { clock.record("buy_intent"); setBuyChoice(true); }}><ShoppingBag size={18} /> Simulate purchase</Button>
            {buyChoice && <Alert>Simulated interest recorded. No payment is required.</Alert>}</div>}
      </Modal>}
    </>}
  </>;
}

function Likert({ id, text, selected, select }: { id: string; text: string; selected?: number; select: (n: number) => void }) {
  return <fieldset className="likert" data-question={id}>
    <legend>{text}</legend><div className="likert-choices">{scale.map((option, i) => <label key={option} className={selected === i + 1 ? "selected" : ""}>
      <input type="radio" name={id} checked={selected === i + 1} onChange={() => select(i + 1)} required aria-label={option} />
      <span aria-hidden="true">{i + 1}</span><small>{option}</small>
    </label>)}</div>
  </fieldset>;
}

function Ratings({ ad, protocol, studyKey, clock, advance }: {
  ad: Ad; protocol: Protocol; studyKey: string; clock: AdClock; advance: (s: Study) => void;
}) {
  const draftKey = "adlab-draft-" + ad.exposure_id;
  const [values, setValues] = useState<Record<string, number>>(() => storage.read(draftKey, {}));
  const [questionClock] = useState(() => new QuestionClock(ad.exposure_id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLFormElement>(null);
  const surveyKeys = Object.values(protocol.items).flatMap(group => group.map(([id]) => id));
  const contextKeys = ["product_familiarity", "category_interest"];
  useEffect(() => {
    if (!box.current) return;
    questionClock.start(box.current);
    return () => questionClock.stop();
  }, [questionClock]);
  const set = (id: string, n: number) => {
    questionClock.answered(id);
    const updated = { ...values, [id]: n };
    storage.write(draftKey, updated); setValues(updated);
  };
  async function save(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const reply = await api<Study>(`/study/rate/${ad.exposure_id}`, post({
        answers: Object.fromEntries(surveyKeys.map(id => [id, values[id]])),
        product_familiarity: values.product_familiarity, category_interest: values.category_interest,
        events: clock.events, ...questionClock.payload([...surveyKeys, ...contextKeys]),
      }), studyKey);
      storage.remove(draftKey); questionClock.clear(); clock.clear(); advance(reply);
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <Card className="study-panel rating-card"><h1>Rate the advertisement</h1><p>Answer based on your impression of {ad.name}.</p>
    <form ref={box} onSubmit={save} className="stack">
      {[...Object.values(protocol.items).flat(), ...contextKeys.map(k => [k, protocol.context[k]])].map(([id, text]) =>
        <Likert key={id} id={id} text={text} selected={values[id]} select={n => set(id, n)} />
      )}
      {error && <Alert error>{error}</Alert>}
      <Button type="submit" disabled={busy}>{busy ? "Saving…" : ad.position === 1 ? "Save and view next ad" : "Save and continue"} <ArrowRight size={16} /></Button>
    </form></Card>;
}

function Pick({ id, text, options, value, change }: {
  id: string; text: string; options: string[][]; value?: string | null; change: (value: string) => void;
}) {
  return <fieldset className="pick"><legend>{text}</legend><div>{options.map(([key, label]) => <label key={key} className={value === key ? "selected" : ""}>
    <input type="radio" name={id} checked={value === key} onChange={() => change(key)} required /> {label}
  </label>)}</div></fieldset>;
}

function Awareness({ ads, protocol, studyKey, advance }: { ads: Ad[]; protocol: Protocol; studyKey: string; advance: (s: Study) => void }) {
  const [familiarity, setFamiliarity] = useState<number>();
  const [values, setValues] = useState<Record<string, Record<string, string | null>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (exposure: string, field: string, value: string) => setValues(current => {
    const entry = { ...current[exposure], [field]: value };
    if (field === "noticed" && value !== "yes") entry.recognition = null;
    return { ...current, [exposure]: entry };
  });
  async function finish(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      advance(await api<Study>("/study/finish", post({
        ai_familiarity: familiarity,
        awareness: Object.fromEntries(ads.map(ad =>
          [ad.exposure_id, { recognition: null, ...values[ad.exposure_id] }])),
      }), studyKey));
    } catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  return <><StepBar stage={3} /><Card className="study-panel rating-card"><h1>Final questions</h1>
    <p>Think back to each advertisement. Choose the answer that best matches what you remember.</p>
    <form className="stack" onSubmit={finish}>
      {ads.map(ad => <section className="awareness-ad" key={ad.exposure_id}>
        <div><img src={ad.image} alt="" /><div><small>Advertisement {ad.position}</small><h2>{ad.name}</h2></div></div>
        {["ai_origin", "noticed"].map(field => <Pick key={field} id={ad.exposure_id + field} text={protocol.context[field]}
          options={answers} value={values[ad.exposure_id]?.[field]} change={value => set(ad.exposure_id, field, value)} />)}
        {values[ad.exposure_id]?.noticed === "yes" && <Pick id={ad.exposure_id + "-recognition"} text={protocol.context.recognition}
          options={[["ai", "It said AI was used"], ["other", "It said something else"], ["not_sure", "I’m not sure"]]}
          value={values[ad.exposure_id]?.recognition} change={value => set(ad.exposure_id, "recognition", value)} />}
      </section>)}
      <Likert id="ai_familiarity" text={protocol.context.ai_familiarity} selected={familiarity} select={setFamiliarity} />
      {error && <Alert error>{error}</Alert>}
      <Button type="submit" disabled={busy}>{busy ? "Finishing…" : "Finish study"} <ArrowRight size={16} /></Button>
    </form></Card></>;
}
