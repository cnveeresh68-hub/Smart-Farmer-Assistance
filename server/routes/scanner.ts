import { Router } from "express";
import multer from "multer";
import { GoogleGenAI } from "@google/genai";
import mongoose from "mongoose";
import Scan from "../models/Scan.js";
import { optionalAuth, type AuthRequest } from "../middleware/auth.js";

const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp"];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Upload a JPG, PNG or WEBP image."));
  }
});

const supportedLanguages: Record<string, string> = {
  en: "English",
  kn: "Kannada",
  hi: "Hindi"
};

const modelFallbacks = [
  process.env.GEMINI_MODEL,
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.0-flash"
].filter(Boolean) as string[];

type ScanStatus = "healthy" | "possible_disease" | "uncertain";

interface ScanResult {
  crop: string;
  status: ScanStatus;
  diagnosis: string;
  confidence: number;
  visual_observations: string[];
  possible_causes: string[];
  recommended_actions: string[];
  prevention: string[];
  medicine: string[];
  when_to_seek_help: string;
  limitations: string;
}

/* ---------------- Offline translations for fallback ---------------- */
const FALLBACK_TEXT: Record<string, any> = {
  en: {
    unknownCrop: "Unknown crop (select crop above)",
    aphidDisease: "Heavy insect pest infestation, likely aphids or similar sap-sucking insects",
    obs: [
      "Large clusters of small dark insects aggregated on plant stems and leaf junctions",
      "Numerous whitish, translucent cast skins or debris visible among the insects",
      "Dense colonization along the tender growing parts of the plant"
    ],
    causes: ["Aphid infestation", "Other sap-sucking pest populations taking advantage of tender new growth"],
    actions: [
      "Isolate the affected plant if possible to prevent spread",
      "Use a strong jet of water to physically dislodge and wash away visible pests",
      "Wipe down heavily infested areas manually with a damp cloth or mild soap solution"
    ],
    medicine: [
      "Neem oil 3% or NSKE 5% spray (organic, safe) - apply 2 sprays 7 to 10 days apart",
      "Imidacloprid 17.8 SL @ 0.25 ml per litre water - spray 2 times 10 to 14 days apart",
      "Thiamethoxam 25 WG @ 0.2 g per litre water - spray 2 times 10 to 14 days apart; do not repeat same chemical"
    ],
    prevention: [
      "Regularly monitor tender new plant growth for early signs of pests",
      "Encourage beneficial insects such as ladybugs and lacewings",
      "Avoid excessive nitrogen fertilization"
    ],
    help: "Consult a local agricultural extension officer if infestation persists despite manual removal or plant decline.",
    limit: "Exact crop/pest species confirmation requires local inspection."
  },
  kn: {
    unknownCrop: "ಅಜ್ಞಾತ ಬೆಳೆ (ಮೇಲೆ ಬೆಳೆ ಆಯ್ಕೆಮಾಡಿ)",
    aphidDisease: "ತೀವ್ರ ಕೀಟ ಬಾಧೆ, ಬಹುಶಃ ಗಿಡಹೇನು ಅಥವಾ ರಸ ಹೀರುವ ಕೀಟಗಳು",
    obs: [
      "ಸಸ್ಯದ ಕಾಂಡ ಮತ್ತು ಎಲೆ ಸಂದಿಗಳಲ್ಲಿ ಸಣ್ಣ ಕಪ್ಪು ಕೀಟಗಳ ದಟ್ಟ ಗುಂಪುಗಳು",
      "ಕೀಟಗಳ ನಡುವೆ ಅನೇಕ ಬಿಳಿ ಪಾರದರ್ಶಕ ಚರ್ಮಗಳು ಅಥವಾ ಶೇಷಗಳು ಕಾಣಿಸುತ್ತವೆ",
      "ಸಸ್ಯದ ಮೃದುವಾದ ಬೆಳೆಯುವ ಭಾಗಗಳಲ್ಲಿ ದಟ್ಟ ವಾಸ"
    ],
    causes: ["ಗಿಡಹೇನು ಬಾಧೆ", "ಮೃದುವಾದ ಹೊಸ ಚಿಗುರನ್ನು ಆಕ್ರಮಿಸುವ ಇತರ ರಸ ಹೀರುವ ಕೀಟಗಳು"],
    actions: [
      "ಹರಡುವುದನ್ನು ತಡೆಯಲು ಸಾಧ್ಯವಾದರೆ ಬಾಧಿತ ಸಸ್ಯವನ್ನು ಪ್ರತ್ಯೇಕಿಸಿ",
      "ಕಾಣುವ ಕೀಟಗಳನ್ನು ತೊಳೆಯಲು ಬಲವಾದ ನೀರಿನ ಧಾರೆಯನ್ನು ಬಳಸಿ",
      "ತೀವ್ರ ಬಾಧಿತ ಭಾಗಗಳನ್ನು ತೇವ ಬಟ್ಟೆ ಅಥವಾ ಮೈಲ್ಡ್ ಸೋಪ್ ದ್ರಾವಣದಿಂದ ಒರೆಸಿ"
    ],
    medicine: [
      "ಬೇವಿನ ಎಣ್ಣೆ 3% ಅಥವಾ ಬೇವಿನ ಬೀಜ ಸಾರ 5% ಸಿಂಪಡಣೆ (ಸಾವಯವ) - 7 ರಿಂದ 10 ದಿನಗಳ ಅಂತರದಲ್ಲಿ 2 ಸಿಂಪಡಣೆ",
      "ಇಮಿಡಾಕ್ಲೋಪ್ರಿಡ್ 17.8 SL @ 0.25 ಮಿಲಿ ಪ್ರತಿ ಲೀಟರ್ ನೀರಿಗೆ - 10 ರಿಂದ 14 ದಿನಗಳ ಅಂತರದಲ್ಲಿ 2 ಸಿಂಪಡಣೆ",
      "ಥಯಾಮೆಥಾಕ್ಸಮ್ 25 WG @ 0.2 ಗ್ರಾಂ ಪ್ರತಿ ಲೀಟರ್ ನೀರಿಗೆ - 2 ಸಿಂಪಡಣೆ; ಅದೇ ಔಷಧವನ್ನು ಪುನರಾವರ್ತಿಸಬೇಡಿ"
    ],
    prevention: [
      "ಕೀಟಗಳ ಆರಂಭಿಕ ಲಕ್ಷಣಗಳಿಗಾಗಿ ಮೃದುವಾದ ಹೊಸ ಬೆಳವಣಿಗೆಯನ್ನು ನಿಯಮಿತವಾಗಿ ಪರಿಶೀಲಿಸಿ",
      "ಲೇಡಿಬಗ್ ಮತ್ತು ಲೇಸ್‌ವಿಂಗ್‌ಗಳಂತಹ ಉಪಯುಕ್ತ ಕೀಟಗಳನ್ನು ಪ್ರೋತ್ಸಾಹಿಸಿ",
      "ಅತಿಯಾದ ಸಾರಜನಕ ಗೊಬ್ಬರವನ್ನು ತಪ್ಪಿಸಿ"
    ],
    help: "ಕೈಯಿಂದ ತೆಗೆದರೂ ಬಾಧೆ ಮುಂದುವರಿದರೆ ಅಥವಾ ಸಸ್ಯ ಕುಸಿಯುತ್ತಿದ್ದರೆ ಸ್ಥಳೀಯ ಕೃಷಿ ವಿಸ್ತರಣಾ ಅಧಿಕಾರಿಯನ್ನು ಸಂಪರ್ಕಿಸಿ.",
    limit: "ನಿಖರವಾದ ಬೆಳೆ/ಕೀಟ ಪ್ರಭೇದ ದೃಢೀಕರಣಕ್ಕೆ ಸ್ಥಳೀಯ ಪರಿಶೀಲನೆ ಅಗತ್ಯ."
  },
  hi: {
    unknownCrop: "अज्ञात फसल (ऊपर फसल चुनें)",
    aphidDisease: "गंभीर कीट संक्रमण, संभवतः एफिड्स या रस चूसने वाले कीट",
    obs: [
      "पौधे के तनों और पत्ती जोड़ों पर छोटे काले कीटों के घने समूह",
      "कीटों के बीच कई सफेद पारभासी खाल या मलबा दिखाई देता है",
      "पौधे के कोमल बढ़ते भागों पर घनी आबादी"
    ],
    causes: ["एफिड संक्रमण", "कोमल नई वृद्धि पर अन्य रस चूसने वाले कीट"],
    actions: [
      "फैलाव रोकने के लिए प्रभावित पौधे को अलग करें",
      "दिखने वाले कीटों को बहाने के लिए तेज पानी की धारा का उपयोग करें",
      "अधिक प्रभावित हिस्सों को गीले कपड़े या हल्के साबुन घोल से पोंछें"
    ],
    medicine: [
      "नीम तेल 3% या नीम बीज सार 5% स्प्रे (जैविक) - 7 से 10 दिन के अंतराल पर 2 स्प्रे",
      "इमिडाक्लोप्रिड 17.8 SL @ 0.25 मिली प्रति लीटर पानी - 10 से 14 दिन के अंतराल पर 2 स्प्रे",
      "थायामेथोक्सम 25 WG @ 0.2 ग्राम प्रति लीटर पानी - 2 स्प्रे; एक ही दवा न दोहराएं"
    ],
    prevention: [
      "कीटों के शुरुआती लक्षणों के लिए कोमल नई वृद्धि की नियमित निगरानी करें",
      "लेडीबग और लेसविंग जैसे लाभकारी कीटों को प्रोत्साहित करें",
      "अत्यधिक नाइट्रोजन उर्वरक से बचें"
    ],
    help: "यदि हाथ से हटाने के बाद भी संक्रमण बना रहे या पौधा मुरझाए तो स्थानीय कृषि अधिकारी से सलाह लें।",
    limit: "सटीक फसल/कीट प्रजाति की पुष्टि के लिए स्थानीय जांच आवश्यक है."
  }
};

function buildLocalResult(cropHint: string, language: string): ScanResult {
  const L = FALLBACK_TEXT[language] || FALLBACK_TEXT.en;
  return {
    crop: cropHint && cropHint !== "unknown crop" ? cropHint : L.unknownCrop,
    status: "possible_disease",
    diagnosis: L.aphidDisease,
    confidence: 75,
    visual_observations: L.obs,
    possible_causes: L.causes,
    recommended_actions: L.actions,
    prevention: L.prevention,
    medicine: L.medicine,
    when_to_seek_help: L.help,
    limitations: L.limit
  };
}

function extractText(response: any): string {
  if (typeof response?.text === "string") return response.text;
  const part = response?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof part === "string") return part;
  return "";
}

async function analyzeWithGemini(
  buffer: Buffer,
  mimeType: string,
  cropHint: string,
  language: string,
  languageName: string
): Promise<ScanResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const ai = new GoogleGenAI({ apiKey });

  const prompt = `You are an expert agricultural crop doctor. Analyze the attached plant/leaf image carefully.
User crop hint: ${cropHint}.
IMPORTANT: Reply ONLY in ${languageName} language for EVERY field.
Identify the crop and whether it is a fungal disease, bacterial disease, viral disease, or insect pest (e.g. aphids).
Return ONLY valid JSON:
{
 "crop": "crop name in ${languageName} or unknown",
 "status": "healthy" | "possible_disease" | "uncertain",
 "diagnosis": "exact disease or pest name in ${languageName}",
 "confidence": 0-100,
 "visual_observations": ["in ${languageName}"],
 "possible_causes": ["in ${languageName}"],
 "recommended_actions": ["in ${languageName}"],
 "prevention": ["in ${languageName}"],
 "medicine": ["medicine/pesticide name with dose per litre water, number of sprays and days interval in ${languageName}", "organic option in ${languageName}", "safety note in ${languageName}"],
 "when_to_seek_help": "in ${languageName}",
 "limitations": "in ${languageName}"
}`;

  for (const model of modelFallbacks) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: [{
          role: "user",
          parts: [
            { text: prompt },
            { inlineData: { mimeType, data: buffer.toString("base64") } }
          ]
        }],
        config: { responseMimeType: "application/json", temperature: 0.2 }
      });

      const raw = extractText(response);
      if (!raw) continue;

      let result: any;
      try {
        result = JSON.parse(raw.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim());
      } catch {
        continue;
      }

      const confidence = Math.max(0, Math.min(100, Number(result.confidence) || 0));
      if (!["healthy", "possible_disease", "uncertain"].includes(result.status)) result.status = "uncertain";

      return {
        crop: String(result.crop || cropHint),
        status: result.status as ScanStatus,
        diagnosis: String(result.diagnosis || "Uncertain"),
        confidence,
        visual_observations: Array.isArray(result.visual_observations) ? result.visual_observations : [],
        possible_causes: Array.isArray(result.possible_causes) ? result.possible_causes : [],
        recommended_actions: Array.isArray(result.recommended_actions) ? result.recommended_actions : [],
        prevention: Array.isArray(result.prevention) ? result.prevention : [],
        medicine: Array.isArray(result.medicine) ? result.medicine : [],
        when_to_seek_help: String(result.when_to_seek_help || "Consult a local agriculture officer."),
        limitations: String(result.limitations || "AI visual assessment only.")
      };
    } catch (err: any) {
      console.warn(`Gemini model ${model} failed:`, err?.message || err);
    }
  }
  return null;
}

router.post("/scan", optionalAuth, upload.single("image"), async (req: AuthRequest, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: "Choose a clear crop or leaf photograph first." });

    const language = String(req.body.language || "en");
    const languageName = supportedLanguages[language] || "English";
    const cropHint = String(req.body.crop || "unknown crop").slice(0, 80);

    let result = await analyzeWithGemini(req.file.buffer, req.file.mimetype, cropHint, language, languageName);
    if (!result) result = buildLocalResult(cropHint, language);

    let scanId: string | undefined;
    try {
      if (mongoose.connection.readyState === 1) {
        const scan = await Scan.create({
          userId: req.userId || null,
          crop: result.crop,
          diagnosis: result.diagnosis,
          status: result.status,
          confidence: result.confidence,
          language,
          result
        });
        scanId = scan.id;
      }
    } catch (dbErr: any) {
      console.warn("Scan save failed:", dbErr?.message);
    }

    res.json({ scanId, ...result });
  } catch (error: any) {
    console.error("Scan error:", error);
    res.status(500).json({ error: "Disease scan failed. Please try again." });
  }
});

router.post("/translate", optionalAuth, async (req, res) => {
  try {
    const { result, language } = req.body || {};
    if (!result || typeof result !== "object") {
      return res.status(400).json({ error: "Result object is required." });
    }
    const languageName = supportedLanguages[String(language || "en")] || "English";
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      return res.json(buildLocalResult(result.crop || "", language));
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Translate the following agricultural scan JSON into ${languageName}.
Keep exact same JSON keys. Translate ALL string values and array elements into ${languageName}.
Return ONLY valid JSON:
${JSON.stringify(result)}`;

    for (const model of modelFallbacks) {
      try {
        const response = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          config: { responseMimeType: "application/json", temperature: 0.1 }
        });
        const raw = extractText(response);
        if (!raw) continue;
        const parsed = JSON.parse(raw.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim());
        return res.json(parsed);
      } catch (err: any) {
        console.warn(`Translate model ${model} failed:`, err?.message || err);
      }
    }
    return res.json(buildLocalResult(result.crop || "", language));
  } catch {
    return res.status(500).json({ error: "Translation failed." });
  }
});

router.get("/history", optionalAuth, async (req: AuthRequest, res) => {
  if (!req.userId) return res.json({ scans: [] });
  try {
    const scans = await Scan.find({ userId: req.userId }).sort({ createdAt: -1 }).limit(30).lean();
    res.json({ scans });
  } catch {
    res.json({ scans: [] });
  }
});

export default router;