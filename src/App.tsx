import { useEffect, useMemo, useState, useRef } from "react";
import {
  Activity, CalendarDays, CloudSun, Home, Leaf, Menu, ScanLine, Sprout,
  Store, X, Languages, LogIn, LogOut, Upload, AlertTriangle, Volume2, Square
} from "lucide-react";
import { crops, calendar, marketExamples } from "./data";
import { translations, type Lang } from "./i18n";

type Page = "dashboard" | "doctor" | "crops" | "calendar" | "weather" | "market" | "guide";
type ScanResult = {
  crop?: string; status?: "healthy" | "possible_disease" | "uncertain"; diagnosis?: string; confidence?: number;
  visual_observations?: string[]; possible_causes?: string[]; recommended_actions?: string[];
  prevention?: string[]; medicine?: string[]; when_to_seek_help?: string; limitations?: string; scanId?: string;
};

const API = (import.meta as any).env?.VITE_API_URL || "";
const nav: { id: Page; icon: any; key: string }[] = [
  { id:"dashboard", icon:Home, key:"dashboard" }, { id:"doctor", icon:ScanLine, key:"doctor" },
  { id:"crops", icon:Sprout, key:"crops" }, { id:"calendar", icon:CalendarDays, key:"calendar" },
  { id:"weather", icon:CloudSun, key:"weather" }, { id:"market", icon:Store, key:"market" },
  { id:"guide", icon:Leaf, key:"guide" }
];

const gttsLangMap: Record<Lang, string> = {
  en: "en",
  kn: "kn",
  hi: "hi"
};

const OFFLINE_MAP: Record<"kn" | "hi", [string, string][]> = {
  kn: [
    ["Heavy insect pest infestation", "ತೀವ್ರ ಕೀಟ ಬಾಧೆ"],
    ["aphids", "ಗಿಡಹೇನು"],
    ["sap-sucking insects", "ರಸ ಹೀರುವ ಕೀಟಗಳು"],
    ["Aphid infestation", "ಗಿಡಹೇನು ಬಾಧೆ"],
    ["Possible", "ಸಂಭಾವ್ಯ"],
    ["Not enough evidence", "ಸಾಕಷ್ಟು ಪುರಾವೆ ಇಲ್ಲ"],
    ["Healthy", "ಆರೋಗ್ಯಕರ"],
    ["fungal", "ಶಿಲೀಂಧ್ರ"],
    ["pest", "ಕೀಟ"],
    ["disease", "ರೋಗ"],
    ["spray", "ಸಿಂಪಡಣೆ"],
    ["medicine", "ಔಷಧಿ"],
    ["litre", "ಲೀಟರ್"],
    ["water", "ನೀರು"],
    ["Neem oil", "ಬೇವಿನ ಎಣ್ಣೆ"]
  ],
  hi: [
    ["Heavy insect pest infestation", "गंभीर कीट संक्रमण"],
    ["aphids", "एफिड्स"],
    ["sap-sucking insects", "रस चूसने वाले कीट"],
    ["Aphid infestation", "एफिड संक्रमण"],
    ["Possible", "संभावित"],
    ["Not enough evidence", "पर्याप्त सबूत नहीं"],
    ["Healthy", "स्वस्थ"],
    ["fungal", "कवक"],
    ["pest", "कीट"],
    ["disease", "रोग"],
    ["spray", "स्प्रे"],
    ["medicine", "दवा"],
    ["litre", "लीटर"],
    ["water", "पानी"],
    ["Neem oil", "नीम तेल"]
  ]
};

function offlineTranslateText(text: string, lang: "kn" | "hi"): string {
  if (!text) return text;
  let out = text;
  for (const [en, tr] of OFFLINE_MAP[lang]) {
    out = out.split(en).join(tr);
  }
  return out;
}

function translateResultOffline(r: ScanResult, lang: Lang): ScanResult {
  if (lang === "en") return r;
  const mapArr = (arr?: string[]) => arr?.map(x => offlineTranslateText(x, lang));
  return {
    ...r,
    crop: r.crop ? offlineTranslateText(r.crop, lang) : r.crop,
    diagnosis: r.diagnosis ? offlineTranslateText(r.diagnosis, lang) : r.diagnosis,
    visual_observations: mapArr(r.visual_observations),
    possible_causes: mapArr(r.possible_causes),
    recommended_actions: mapArr(r.recommended_actions),
    prevention: mapArr(r.prevention),
    medicine: mapArr(r.medicine),
    when_to_seek_help: r.when_to_seek_help ? offlineTranslateText(r.when_to_seek_help, lang) : r.when_to_seek_help,
    limitations: r.limitations ? offlineTranslateText(r.limitations, lang) : r.limitations
  };
}

export default function App() {
  const [lang, setLang] = useState<Lang>("en");
  const [page, setPage] = useState<Page>("dashboard");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [crop, setCrop] = useState("");
  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [token, setToken] = useState(localStorage.getItem("sfa_token") || "");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login"|"register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  const cancelTokenRef = useRef(0);

  const t = translations[lang];
  const currentPage = nav.find(n => n.id === page);
  const pageTitle = currentPage ? t[currentPage.key] : t.dashboard;

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
    stopSpeaking();
  }, [preview]);

  const stopSpeaking = () => {
    cancelTokenRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  const buildSpeechText = (r: ScanResult) => {
    const lines: string[] = [];
    lines.push(`${r.crop || ""}. ${t.diagnosisLabel}: ${r.diagnosis || "Unknown"}`);
    if (typeof r.confidence === "number") {
      lines.push(`${t.confidence}: ${r.confidence}%`);
    }
    if (r.visual_observations?.length) {
      lines.push(`${t.observations}: ${r.visual_observations.join(". ")}`);
    }
    if (r.possible_causes?.length) {
      lines.push(`${t.causes}: ${r.possible_causes.join(". ")}`);
    }
    if (r.recommended_actions?.length) {
      lines.push(`${t.actions}: ${r.recommended_actions.join(". ")}`);
    }
    if (r.medicine?.length) {
      lines.push(`${t.medicine}: ${r.medicine.join(". ")}`);
    }
    if (r.prevention?.length) {
      lines.push(`${t.prevention}: ${r.prevention.join(". ")}`);
    }
    if (r.when_to_seek_help) {
      lines.push(`${t.help}: ${r.when_to_seek_help}`);
    }
    lines.push(t.warning);
    return lines.join(". ");
  };

  const chunkText = (text: string, maxLen = 180) => {
    const parts: string[] = [];
    let current = "";
    const sentences = text.split(/(?<=[.!?।])\s+/);
    for (const s of sentences) {
      if ((current + " " + s).length <= maxLen) {
        current = (current ? current + " " : "") + s;
      } else {
        if (current) parts.push(current);
        if (s.length <= maxLen) {
          current = s;
        } else {
          let start = 0;
          while (start < s.length) {
            parts.push(s.slice(start, start + maxLen));
            start += maxLen;
          }
          current = "";
        }
      }
    }
    if (current) parts.push(current);
    return parts.filter(Boolean);
  };

  const playGoogleTtsChunks = async (text: string, gLang: string) => {
    const chunks = chunkText(text, 180);
    const myToken = ++cancelTokenRef.current;
    setSpeaking(true);

    for (const chunk of chunks) {
      if (myToken !== cancelTokenRef.current) {
        setSpeaking(false);
        return;
      }
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(gLang)}&q=${encodeURIComponent(chunk)}`;
      await new Promise<void>((resolve, reject) => {
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error("audio error"));
        audio.play().catch(reject);
      }).catch(err => {
        throw err;
      });
    }

    if (myToken === cancelTokenRef.current) setSpeaking(false);
  };

  const speakResult = async () => {
    if (!result) return;
    if (speaking) {
      stopSpeaking();
      return;
    }

    const text = buildSpeechText(result);
    const gLang = gttsLangMap[lang];

    try {
      await playGoogleTtsChunks(text, gLang);
    } catch {
      if (!("speechSynthesis" in window)) {
        setError("Speech not supported in this browser.");
        setSpeaking(false);
        return;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      const targetLang = lang === "kn" ? "kn-IN" : lang === "hi" ? "hi-IN" : "en-IN";
      utter.lang = targetLang;
      const voices = window.speechSynthesis.getVoices();
      const match = voices.find(v => v.lang.toLowerCase().startsWith(lang === "kn" ? "kn" : lang === "hi" ? "hi" : "en"));
      if (match) utter.voice = match;
      utter.onstart = () => setSpeaking(true);
      utter.onend = () => setSpeaking(false);
      utter.onerror = () => setSpeaking(false);
      utterRef.current = utter;
      window.speechSynthesis.speak(utter);
    }
  };

  const changeLanguage = async (nextLang: Lang) => {
    stopSpeaking();
    setError("");
    const prevLang = lang;
    setLang(nextLang);

    if (!result || nextLang === prevLang) return;
    setTranslating(true);

    try {
      const response = await fetch(`${API}/api/translate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ result, language: nextLang })
      });
      const data = await response.json();
      if (response.ok && data && typeof data === "object" && data.diagnosis) {
        setResult({ ...data, scanId: result.scanId });
        setTranslating(false);
        return;
      }
    } catch {}

    try {
      const fields = [
        result.crop || "",
        result.diagnosis || "",
        ...(result.visual_observations || []),
        ...(result.possible_causes || []),
        ...(result.recommended_actions || []),
        ...(result.medicine || []),
        ...(result.prevention || []),
        result.when_to_seek_help || "",
        result.limitations || ""
      ];
      const q = fields.join("\n");
      const trRes = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${nextLang}&dt=t&q=${encodeURIComponent(q)}`);
      const trData = await trRes.json();
      const translatedLines: string[] = Array.isArray(trData?.[0])
        ? trData[0].map((seg: any) => seg[0]).join("").split("\n")
        : [];
      if (translatedLines.length === fields.length) {
        let idx = 0;
        const take = () => translatedLines[idx++] || "";
        const nextResult: ScanResult = {
          ...result,
          crop: take(),
          diagnosis: take(),
          visual_observations: (result.visual_observations || []).map(() => take()),
          possible_causes: (result.possible_causes || []).map(() => take()),
          recommended_actions: (result.recommended_actions || []).map(() => take()),
          medicine: (result.medicine || []).map(() => take()),
          prevention: (result.prevention || []).map(() => take()),
          when_to_seek_help: take(),
          limitations: take()
        };
        setResult(nextResult);
        setTranslating(false);
        return;
      }
    } catch {}

    setResult(translateResultOffline(result, nextLang));
    setTranslating(false);
  };

  const selectFile = (next: File | null) => {
    setError(""); setResult(null); stopSpeaking();
    if (!next) return;
    if (!["image/jpeg","image/png","image/webp"].includes(next.type)) { setError("Please select a JPG, PNG or WEBP image."); return; }
    if (next.size > 8 * 1024 * 1024) { setError("Image must be 8 MB or smaller."); return; }
    if (preview) URL.revokeObjectURL(preview);
    setFile(next); setPreview(URL.createObjectURL(next));
  };

  const runScan = async () => {
    if (!file) { setError("Please choose a clear crop photograph."); return; }
    stopSpeaking();
    setBusy(true); setError(""); setResult(null);
    try {
      const body = new FormData();
      body.append("image", file); body.append("crop", crop || "unknown crop"); body.append("language", lang);
      const response = await fetch(`${API}/api/scan`, { method:"POST", headers: token ? { Authorization:`Bearer ${token}` } : {}, body });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || t.error);
      setResult(data);
    } catch (e: any) { setError(e.message || t.error); }
    finally { setBusy(false); }
  };

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault(); setError("");
    try {
      const response = await fetch(`${API}/api/auth/${authMode}`, { method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({name:authName,email:authEmail,password:authPassword}) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Authentication failed");
      localStorage.setItem("sfa_token", data.token); setToken(data.token); setAuthOpen(false);
    } catch (e:any) { setError(e.message); }
  };

  const diseaseGuide = useMemo(() => [
    ["Rice","Blast, bacterial leaf blight, sheath blight","Look for lesions, leaf drying or sheath symptoms. Confirm locally before treatment."],
    ["Maize","Northern leaf blight, rust, fall armyworm damage","Check lesion pattern and whether damage is fungal or insect-related."],
    ["Ragi","Blast and leaf spots","Inspect finger/neck regions and leaf lesions; seek local diagnosis."],
    ["Cotton","Leaf curl symptoms, wilt, bollworm damage","Check leaf curling, wilting and boll damage; several causes can look similar."],
    ["Groundnut","Tikka/leaf spot, rust","Look for circular leaf spots or rust pustules; avoid diagnosing from one unclear photo."]
  ], []);

  const openPage = (id: Page) => { setPage(id); setMobileOpen(false); setError(""); stopSpeaking(); };

  return <div className="app-shell">
    <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
      <div className="brand"><div className="brand-mark"><Sprout size={23}/></div><div><b>{t.app}</b><small>AGRI • DIGITAL • SUPPORT</small></div></div>
      <div className="nav-label">MENU</div>
      {nav.map(item => { const Icon = item.icon; return <button key={item.id} className={`nav-item ${page===item.id?"active":""}`} onClick={()=>openPage(item.id)}><Icon size={18}/><span>{t[item.key]}</span></button>; })}
      <div className="sidebar-bottom"><div className="help-card"><Leaf size={18}/><b>Grow smarter</b><span>Use local expert advice for important crop decisions.</span></div>
      {token ? <button className="nav-item" onClick={()=>{localStorage.removeItem("sfa_token");setToken("");}}><LogOut size={18}/>{t.signOut}</button> : <button className="nav-item" onClick={()=>setAuthOpen(true)}><LogIn size={18}/>{t.signIn}</button>}</div>
    </aside>

    <main className="main">
      <header className="topbar"><button className="icon-button mobile-menu" onClick={()=>setMobileOpen(!mobileOpen)} aria-label="Toggle menu">{mobileOpen?<X/>:<Menu/>}</button><div><div className="eyebrow">SMART AGRICULTURE PLATFORM</div><h1>{pageTitle}</h1></div><div className="top-actions"><Languages size={18}/><select value={lang} onChange={e=>changeLanguage(e.target.value as Lang)} aria-label="Language"><option value="en">English</option><option value="kn">ಕನ್ನಡ</option><option value="hi">हिन्दी</option></select></div></header>

      {page==="dashboard" && <section className="content">
        <div className="hero">
          <div>
            <span className="pill">FARMER SUPPORT • SMART AGRICULTURE</span>
            <h2>{t.welcome}</h2>
            <p>{t.subtitle}</p>
            <button className="primary" onClick={()=>openPage("doctor")}>
              <ScanLine size={17}/> {t.doctor}
            </button>
          </div>
          <div className="hero-art"><Sprout size={104}/></div>
        </div>

        <div className="stats-grid">
          <Stat icon={<ScanLine/>} title="AI Crop Doctor" value="Photo assessment" onClick={()=>openPage("doctor")}/>
          <Stat icon={<Sprout/>} title="District Crops" value={`${crops.length} crop profiles`} onClick={()=>openPage("crops")}/>
          <Stat icon={<CalendarDays/>} title="Crop Calendar" value="Seasonal guidance" onClick={()=>openPage("calendar")}/>
          <Stat icon={<Activity/>} title="Disease Guide" value="Common crop issues" onClick={()=>openPage("guide")}/>
        </div>

        <div className="section-heading">
          <div>
            <span className="eyebrow">EXPLORE</span>
            <h2>Farm tools</h2>
          </div>
        </div>
        <div className="quick-grid">
          {nav.slice(1).map(n=>{
            const I = n.icon;
            return (
              <button className="quick-card" onClick={()=>openPage(n.id)} key={n.id}>
                <I/><b>{t[n.key]}</b>
                <span>Open module <span aria-hidden>→</span></span>
              </button>
            );
          })}
        </div>
      </section>}

      {page==="doctor" && <section className="content"><div className="intro"><span className="pill">AI VISION ASSISTANT</span><h2>{t.scanTitle}</h2><p>{t.scanDesc}</p></div><div className="scanner-layout"><div className="panel upload-panel"><label className="field-label">{t.cropHint}</label><select value={crop} onChange={e=>setCrop(e.target.value)}><option value="">{t.choose}</option>{crops.map(c=><option key={c.en}>{c.en}</option>)}</select><label className="dropzone">{preview?<img src={preview} alt="Selected crop preview"/>:<><Upload size={32}/><b>{t.upload}</b><span>{t.uploadHint}</span></>}<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e=>selectFile(e.target.files?.[0]||null)}/></label><button className="primary full" disabled={!file||busy} onClick={runScan}>{busy?<><span className="spinner"/> {t.analyzing}</>:<><ScanLine size={18}/>{t.scan}</>}</button>{error&&<div className="error">{error}</div>}<div className="notice"><AlertTriangle size={17}/><span>{t.warning}</span></div></div>
        <div className="panel result-panel"><div className="panel-title"><h3>Analysis result</h3><div className="result-actions">{translating && <span className="translating-tag">{t.translating}</span>}{result && <button className="speak-btn" onClick={speakResult} title={speaking ? t.stop : t.listen} aria-label={speaking ? t.stop : t.listen}>{speaking ? <Square size={14}/> : <Volume2 size={15}/>} {speaking ? t.stop : t.listen}</button>}{result&&<span className={`status ${result.status}`}>{result.status==="healthy"?t.healthy:result.status==="possible_disease"?t.disease:t.uncertain}</span>}</div></div>{!result?<div className="empty-result"><ScanLine size={42}/><b>Your result will appear here</b><span>Upload a clear photo showing the affected leaf and, if possible, the whole plant.</span></div>:<><h2 className="diagnosis">{result.diagnosis}</h2><p className="muted">{result.crop}</p><div className="confidence"><div><span>{t.confidence}</span><b>{result.confidence}%</b></div><div className="meter"><i style={{width:`${result.confidence}%`}}/></div></div><ResultList title={t.observations} items={result.visual_observations}/><ResultList title={t.causes} items={result.possible_causes}/><ResultList title={t.actions} items={result.recommended_actions}/><ResultList title={t.medicine} items={result.medicine}/><ResultList title={t.prevention} items={result.prevention}/><div className="expert"><b>{t.help}</b><p>{result.when_to_seek_help}</p><small>{result.limitations}</small></div></>}</div></div></section>}

      {page==="crops" && <section className="content"><div className="intro"><span className="pill">KARNATAKA AGRICULTURE</span><h2>{t.district}</h2><p>Illustrative crop profiles. Confirm district suitability, varieties and sowing dates with local agriculture offices.</p></div><div className="crop-grid">{crops.map((c,i)=><article className="crop-card" key={c.en}><div className={`crop-visual crop-${i%6}`}><Sprout size={42}/><span>{c.en}</span></div><div className="crop-body"><h3>{lang==="kn"?c.kn:lang==="hi"?c.hi:c.en}</h3><p><b>{t.season}:</b> {c.season}</p><p><b>{t.water}:</b> {c.water}</p><p><b>{t.districts}:</b> {c.districts}</p></div></article>)}</div></section>}

      {page==="calendar" && <section className="content"><div className="intro"><span className="pill">SEASONAL PLANNING</span><h2>{t.calendarTitle}</h2><p>General planning guide for Karnataka; local rainfall and crop calendars vary by taluk.</p></div><div className="timeline">{calendar.map(([month,title,desc])=><article className="timeline-item" key={month}><div className="timeline-dot"/><span>{month}</span><h3>{title}</h3><p>{desc}</p></article>)}</div></section>}

      {page==="weather" && <section className="content"><div className="intro"><span className="pill">WEATHER PLANNING</span><h2>{t.weather}</h2><p>{t.weatherNote}</p></div><div className="panel"><CloudSun size={42}/><h3>Live weather is not configured yet</h3><p>Add a trusted weather API and location permission before using forecasts for farm decisions. No fabricated live readings are shown.</p></div></section>}

      {page==="market" && <section className="content"><div className="intro"><span className="pill">MARKET WATCH</span><h2>{t.marketTitle}</h2><p>{t.marketNote}</p></div><div className="panel table-wrap"><table><thead><tr><th>Crop</th><th>Market</th><th>Price status</th></tr></thead><tbody>{marketExamples.map(x=><tr key={x.crop}><td>{x.crop}</td><td>{x.market}</td><td>{x.note}</td></tr>)}</tbody></table><a href="https://enam.gov.in/web/" target="_blank" rel="noreferrer">Visit official eNAM portal ↗</a></div></section>}

      {page==="guide" && <section className="content"><div className="intro"><span className="pill">FIELD REFERENCE</span><h2>{t.guide}</h2><p>Common examples, not a complete disease catalogue or a substitute for diagnosis.</p></div><div className="guide-grid">{diseaseGuide.map(([name,issues,desc])=><article className="panel" key={name}><Leaf/><h3>{name}</h3><b>{issues}</b><p>{desc}</p></article>)}</div></section>}
      <footer>Smart Farmer Assistance • AI-supported information, verify critical decisions locally.</footer>
    </main>
    {mobileOpen&&<button className="scrim" onClick={()=>setMobileOpen(false)} aria-label="Close navigation"/>}
    {authOpen&&<div className="modal-backdrop"><form className="modal" onSubmit={submitAuth}><button type="button" className="modal-close" onClick={()=>setAuthOpen(false)}><X/></button><h2>{authMode==="login"?t.signIn:t.register}</h2>{authMode==="register"&&<input placeholder={t.name} value={authName} onChange={e=>setAuthName(e.target.value)} required/>}<input type="email" placeholder={t.email} value={authEmail} onChange={e=>setAuthEmail(e.target.value)} required/><input type="password" minLength={8} placeholder={t.password} value={authPassword} onChange={e=>setAuthPassword(e.target.value)} required/><button className="primary full">{authMode==="login"?t.signIn:t.register}</button><button type="button" className="text-button" onClick={()=>setAuthMode(authMode==="login"?"register":"login")}>{authMode==="login"?"Create an account":"Already registered? Sign in"}</button>{error&&<div className="error">{error}</div>}</form></div>}
  </div>;
}

function Stat({icon,title,value,onClick}:{icon:React.ReactNode;title:string;value:string;onClick:()=>void}) { return <button className="stat-card" onClick={onClick}><div className="stat-icon">{icon}</div><b>{title}</b><span>{value}</span></button>; }
function ResultList({title,items}:{title:string;items?:string[]}) { if(!items?.length)return null;return <section className="result-list"><h4>{title}</h4><ul>{items.map((x,i)=><li key={i}>{x}</li>)}</ul></section>; }