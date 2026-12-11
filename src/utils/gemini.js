export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

async function callGemini({ apiKey, model = DEFAULT_GEMINI_MODEL, prompt, jsonMode = false }) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Nincs beállítva Gemini API kulcs.');
  }

  const cleanModel = (model || DEFAULT_GEMINI_MODEL).trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    cleanModel
  )}:generateContent?key=${encodeURIComponent(apiKey.trim())}`;

  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: jsonMode ? 0.3 : 0.7,
      ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
    },
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status} hiba a Gemini API hívásakor.`;
    throw new Error(msg);
  }

  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    throw new Error('Üres válasz érkezett a Gemini modelltől.');
  }

  if (jsonMode) {
    const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  }

  return text.trim();
}

export async function testGeminiConnection(apiKey, model = DEFAULT_GEMINI_MODEL) {
  const reply = await callGemini({
    apiKey,
    model,
    prompt: 'Válaszolj röviden magyarul egy mondatban: "A Gemini kapcsolat működik!"',
  });
  return reply;
}

export async function evaluateAnswerWithAI(
  apiKey,
  model,
  { term, expectedDefinition, userAnswer, reverseMode = false }
) {
  const prompt = reverseMode
    ? `Te egy szigorú, de igazságos magyar egyetemi oktató vagy. A hallgató a definíció alapján próbálja megnevezni a keresett fogalmat. Értékeld a válaszát!
Fontos: Ha a hallgató rossz fogalmat adott meg, összekeverte mással, vagy túl általános, a score legyen 50 alatt és az isCorrect legyen false! Elfogadható a pontos fogalomnév vagy annak egyértelmű, szakmailag helyes szinonimája/megnevezése (score >= 65).

Megadott definíció: "${expectedDefinition}"
Elvárt fogalom: "${term}"
Hallgató válasza: "${userAnswer}"

Adj vissza KIZÁRÓLAG egy érvényes JSON objektumot az alábbi mezőkkel:
{
  "score": <egész szám 0 és 100 között>,
  "isCorrect": <true ha a helyes fogalmat nevezte meg (score >= 65), különben false>,
  "feedback": "<1-2 mondatos, pontos magyar nyelvű visszajelzés>",
  "missingKeyPoints": ["<pontosítás, ha szükséges>"]
}`
    : `Te egy szigorú, de igazságos magyar egyetemi oktató vagy. Értékeld a hallgató válaszát tartalmilag!
Fontos: Ha a válasz tárgyilagosan téves, összekeveri más fogalommal, ellentétes az elvárt definícióval, vagy túl általános/üres, akkor a score legyen 50 alatt és az isCorrect legyen false! Csak akkor legyen isCorrect true (és score >= 65), ha a fogalom lényegi jelentése helyesen megjelenik.

Fogalom: "${term}"
Elvárt definíció: "${expectedDefinition}"
Hallgató válasza: "${userAnswer}"

Adj vissza KIZÁRÓLAG egy érvényes JSON objektumot az alábbi mezőkkel:
{
  "score": <egész szám 0 és 100 között>,
  "isCorrect": <true ha a lényeg helyesen megvan (score >= 65), különben false>,
  "feedback": "<1-2 mondatos, pontos magyar nyelvű visszajelzés>",
  "missingKeyPoints": ["<hiányzó vagy téves kulcsgondolat 1>", "<hiányzó kulcsgondolat 2>"]
}`;

  return callGemini({ apiKey, model, prompt, jsonMode: true });
}

export async function generateMnemonicWithAI(apiKey, model, { term, definition, example }) {
  const prompt = `Adj egy rövid, kreatív, könnyen megjegyezhető magyar nyelvű memóriatrükköt (asszociációt vagy hétköznapi hasonlatot) ehhez az egyetemi fogalomhoz, hogy a hallgató azonnal megjegyezze vizsgára. Max 2-3 mondat!

Fogalom: ${term}
Definíció: ${definition}
${example ? `Példa: ${example}` : ''}`;

  return callGemini({ apiKey, model, prompt, jsonMode: false });
}

export async function generateExamScenariosWithAI(apiKey, model, cards) {
  // Pick up to 10 cards (preferring due or less-mastered ones) to craft 4 rich scenarios
  const shuffled = [...cards].sort(() => Math.random() - 0.5).slice(0, 10);
  const conceptList = shuffled
    .map((c, i) => `${i + 1}. ${c.term}: ${c.definition}${c.example ? ` (Példa: ${c.example})` : ''}`)
    .join('\n');

  const prompt = `Te egy magyar egyetemi vizsgáztató professzor vagy. Az alábbi fogalmak alapján készíts 4 életszerű, vizsgaszintű esettanulmány / szituációs feleletválasztós kérdést magyar nyelven.
Ne csak a definíciót kérdezd vissza szó szerint, hanem írj egy rövid, valószerű élethelyzetet vagy szakpolitikai/szakmai szituációt, amelyben a hallgatónak fel kell ismernie, melyik fogalomról van szó, vagy hogyan alkalmazható!

Fogalmak:
${conceptList}

Adj vissza KIZÁRÓLAG egy JSON tömböt pontosan 4 elemmel, az alábbi struktúrával:
[
  {
    "scenario": "<2-3 mondatos életszerű szituáció vagy vizsgakérdés magyarul>",
    "options": ["<opció A>", "<opció B>", "<opció C>", "<opció D>"],
    "correctIndex": <0, 1, 2 vagy 3>,
    "explanation": "<2 mondatos magyar nyelvű indoklás, miért ez a helyes válasz>",
    "relatedTerm": "<a kapcsolódó fogalom neve>"
  }
]`;

  return callGemini({ apiKey, model, prompt, jsonMode: true });
}
