import {
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  mkdirSync,
} from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { dir, stores } from "./core.js";
const file = join(dir, "credentials.json");
const secrets = () => (existsSync(file) ? JSON.parse(readFileSync(file)) : {});
export const hasKey = (provider) => !!secrets()[provider];
export function saveKey(provider, key) {
  if (!["Azure", "OpenAI", "Gemini", "Claude"].includes(provider))
    throw Error("Invalid provider");
  const values = secrets();
  if (key) values[provider] = key;
  else delete values[provider];
  writeFileSync(file + ".tmp", JSON.stringify(values), { mode: 0o600 });
  renameSync(file + ".tmp", file);
}
export async function request(url, headers = {}, body, signal, raw = false) {
  let res;
  try {
    res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.any([
        AbortSignal.timeout(120000),
        ...(signal ? [signal] : []),
      ]),
    });
  } catch {
    throw Error("Endpoint unreachable or timed out");
  }
  if (!res.ok)
    throw Error(
      res.status === 429 ? "Rate limit reached" : "Provider HTTP " + res.status,
    );
  return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
}
export async function provider(p, prompt, signal) {
  const key = secrets()[p.provider],
    headers = { "Content-Type": "application/json" },
    model = p.model;
  if (p.provider !== "Ollama" && !key)
    throw Error("Save an API key in Settings");
  if (prompt && !model) throw Error("Choose a model in Settings");
  const messages = [{ role: "user", content: prompt }];
  const post = (url, body) =>
    request(url, headers, JSON.stringify(body), signal);
  if (p.provider === "Ollama") {
    const base = new URL(p.ollama);
    if (!["http:", "https:"].includes(base.protocol))
      throw Error("Invalid Ollama URL");
    return prompt
      ? (
          await post(base.origin + "/api/chat", {
            model,
            messages,
            stream: false,
            format: {
              type: "object",
              required: ["title", "english", "paragraphs"],
              properties: {
                title: { type: "string" },
                english: { type: "string" },
                paragraphs: {
                  type: "array",
                  minItems: 1,
                  maxItems: Math.ceil((p.length || 6) / 3),
                  items: {
                    type: "array",
                    minItems: 1,
                    maxItems: 4,
                    items: {
                      type: "object",
                      required: ["zh", "en"],
                      properties: {
                        zh: { type: "string" },
                        en: { type: "string" },
                      },
                    },
                  },
                },
              },
            },
          })
        ).message.content
      : (await request(base.origin + "/api/tags")).models.map((m) => m.name);
  }
  if (p.provider === "Gemini") {
    headers["x-goog-api-key"] = key;
    const base = "https://generativelanguage.googleapis.com/v1beta/models";
    return prompt
      ? (
          await post(
            base + "/" + encodeURIComponent(model) + ":generateContent",
            {
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: "application/json" },
            },
          )
        ).candidates?.[0]?.content?.parts
          .map((p) => p.text)
          .join("")
      : (await request(base, headers)).models
          .filter((m) =>
            m.supportedGenerationMethods?.includes("generateContent"),
          )
          .map((m) => m.name.replace("models/", ""));
  }
  if (p.provider === "Claude") {
    Object.assign(headers, {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    });
    return prompt
      ? (
          await post("https://api.anthropic.com/v1/messages", {
            model,
            messages,
            max_tokens: 4096,
          })
        ).content
          .filter((c) => c.type === "text")
          .map((c) => c.text)
          .join("")
      : (
          await request("https://api.anthropic.com/v1/models", headers)
        ).data.map((m) => m.id);
  }
  if (p.provider !== "OpenAI") throw Error("Unknown provider");
  headers.Authorization = "Bearer " + key;
  return prompt
    ? (
        await post("https://api.openai.com/v1/responses", {
          model,
          input: prompt,
        })
      ).output
        .flatMap((x) => x.content ?? [])
        .map((x) => x.text ?? "")
        .join("")
    : (await request("https://api.openai.com/v1/models", headers)).data.map(
        (m) => m.id,
      );
}
export function validate(raw) {
  let r;
  try {
    r = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, ""));
  } catch {}
  const str = (s) =>
    typeof s === "string" && s.trim().length > 0 && s.length <= 3000;
  if (
    !r ||
    !str(r.title) ||
    !str(r.english) ||
    !/\p{Script=Han}/u.test(r.title) ||
    !/[a-z]/i.test(r.english) ||
    /^English title$/i.test(r.english.trim()) ||
    !Array.isArray(r.paragraphs) ||
    !r.paragraphs.length ||
    r.paragraphs.length > 32 ||
    !r.paragraphs.every(
      (p) =>
        Array.isArray(p) &&
        p.length &&
        p.length <= 32 &&
        p.every(
          (s) =>
            s &&
            str(s.zh) &&
            str(s.en) &&
            /\p{Script=Han}/u.test(s.zh) &&
            /[a-z]/i.test(s.en) &&
            !/^(?:English (?:sentence|translation)|translation)$/i.test(
              s.en.trim(),
            ) &&
            !/[。！？][^”’」』。！？\s]/u.test(s.zh),
        ),
    )
  )
    throw Error("Invalid reading format");
  return {
    ...r,
    paragraphs: r.paragraphs.map((para) => para.map(({ zh, en }) => [zh, en])),
  };
}
const live = new Map();
export function cancel({ all, run }, batch) {
  for (const { id } of all(
    "select id from jobs where batch=? and status in ('Queued','Generating')",
    batch,
  ))
    live.get(id)?.abort();
  run(
    "update jobs set status='Cancelled' where batch=? and status in ('Queued','Generating')",
    batch,
  );
}
export function cancelAll(store) {
  for (const { batch } of store.all(
    "select distinct batch from jobs where status in ('Queued','Generating')",
  ))
    cancel(store, batch);
}
let working = false;
// Runs one job at a time and takes one from each person in turn, so a large
// batch does not hold up everyone else.
export function drain() {
  work().catch((e) => console.error("Generation stopped: " + e.message));
}
async function work() {
  if (working) return;
  working = true;
  try {
    let found = true;
    while (found) {
      found = false;
      for (const store of stores.values()) {
        const job = store.one(
          "select * from jobs where status='Queued' order by rowid limit 1",
        );
        if (!job) continue;
        found = true;
        await generate(store, job);
      }
    }
  } finally {
    working = false;
  }
}
// After a cancellation this must not use the store. It may have been deleted.
async function generate({ all, run, tx, addReading }, j) {
  const c = new AbortController();
  live.set(j.id, c);
  try {
    run("update jobs set status='Generating' where id=?", j.id);
    const p = JSON.parse(j.request);
    const targets = all(
      `select m.w from members m left join learning l on l.w=m.w where edition=? and level<=? and coalesce(known,0)=0 and (coalesce(state,'New')!='Review' or due<=?) order by (due<=?) desc, random() limit 8`,
      p.edition,
      p.level,
      new Date().toISOString(),
      new Date().toISOString(),
    ).map((x) => x.w);
    const prompt =
      "Write an original self-contained " +
      p.style +
      " in simplified Mandarin for HSK " +
      p.edition +
      " level " +
      p.level +
      ". Aim for " +
      p.length +
      " sentences. Topic: " +
      (p.topic || "choose an everyday situation") +
      ". Prefer level vocabulary, naturally practice some of " +
      targets.join("、") +
      ". Return a JSON object with keys title (an original title in Hanzi), english (its idiomatic English translation), and paragraphs. Each paragraph is an array. Each paragraph contains sentence objects with two fields: zh (one complete sentence in simplified Chinese) and en (the English translation of that sentence). Tell a connected story with an ending. Translate every sentence individually.";
    const r = validate(await provider(p, prompt, c.signal));
    if (!c.signal.aborted)
      tx(() => {
        addReading(j.id, r.title, r.english, p.level, p.edition, r.paragraphs);
        run("update jobs set status='Saved',error='' where id=?", j.id);
      });
  } catch (e) {
    if (!c.signal.aborted)
      run(
        "update jobs set status='Failed',error=? where id=?",
        safeError(e),
        j.id,
      );
  } finally {
    live.delete(j.id);
  }
}
export function safeError(e) {
  return /^(Provider HTTP \d+|Rate limit reached|Endpoint unreachable or timed out|Save an API key in Settings|Choose a model in Settings|Invalid reading format)$/.test(
    e.message,
  )
    ? e.message
    : "Request failed";
}
export function batch({ run, tx }, p, n) {
  if (!Number.isInteger(n) || n < 1 || n > 50)
    throw Error("Choose 1–50 readings");
  const id = randomUUID();
  tx(() => {
    for (let i = 0; i < n; i++)
      run(
        "insert into jobs values(?,?,?,?,?)",
        randomUUID(),
        id,
        JSON.stringify({
          ...p,
          style: ["conversation", "narrative", "everyday scene"][
            (i + Math.floor(id.charCodeAt(0))) % 3
          ],
        }),
        "Queued",
        "",
      );
  });
  drain();
  return id;
}
const xml = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c],
  );
export async function azure(p, text) {
  if (!/^[a-z0-9]{2,32}$/.test(p.region) || !secrets().Azure)
    throw Error("Configure Azure region and key");
  const base =
      "https://" + p.region + ".tts.speech.microsoft.com/cognitiveservices/",
    h = { "Ocp-Apim-Subscription-Key": secrets().Azure };
  if (!text)
    return (await request(base + "voices/list", h))
      .filter((v) => /^zh-(CN|TW|SG)/i.test(v.Locale))
      .map((v) => ({ name: v.ShortName, locale: v.Locale }));
  if (
    !strVoice(p.voice) ||
    !Number.isFinite(+p.speed) ||
    p.speed < 0.5 ||
    p.speed > 2
  )
    throw Error("Select a Mandarin voice");
  const cache = join(dir, "audio");
  mkdirSync(cache, { recursive: true });
  const path = join(
    cache,
    createHash("sha256")
      .update(JSON.stringify(["Azure", p.region, p.voice, p.speed, text]))
      .digest("hex") + ".mp3",
  );
  if (existsSync(path)) return readFileSync(path);
  const bytes = await request(
    base + "v1",
    {
      ...h,
      "Content-Type": "application/ssml+xml",
      "X-Microsoft-OutputFormat": "audio-24khz-48kbitrate-mono-mp3",
    },
    '<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-CN"><voice name="' +
      xml(p.voice) +
      '"><prosody rate="' +
      Math.round(p.speed * 100) +
      '%">' +
      xml(text) +
      "</prosody></voice></speak>",
    undefined,
    true,
  );
  writeFileSync(path, bytes);
  return bytes;
}
function strVoice(s) {
  return typeof s === "string" && /^zh-[\w-]+$/.test(s);
}
