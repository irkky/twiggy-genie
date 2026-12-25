import { z } from "zod";
import { check, Problem } from "../../domain/problem";

const formats = new Map([
  ["audio/webm", "webm"],
  ["audio/mp4", "mp4"],
  ["audio/ogg", "ogg"],
  ["audio/wav", "wav"],
]);
// Public vocabulary only. No user history, imperative sentences or amounts.
const hints = {
  en: "Indian food, Hindi and English. Cart, order, empty, delete, cancel, quantity, plates, pehla, doosra. Mujhe kuch chatpata dikhao, kam mirch, bina moongfali, rupaye ke andar. Masala dosa, idli sambar, paneer butter masala, biryani, chole bhature, dal makhani, pav bhaji, golgappe, khichdi, gulab jamun, rasmalai.",
  hi: "भारतीय खाना, कार्ट, ऑर्डर, खाली, डिलीट, रद्द, मात्रा, प्लेट, पहला, दूसरा, कम मिर्च, बिना मूंगफली, रुपये के अंदर। मसाला डोसा, इडली सांभर, कड़ाही पनीर, बिरयानी, छोले भटूरे, दाल मखनी, पाव भाजी, गोलगप्पे, खिचड़ी, गुलाब जामुन, रसमलाई।",
};
const maximum = 2_000_000;

// Read a bounded binary body. Never persist recordings or log provider responses.
export async function transcribe(req: Request) {
  const language = z
    .enum(["en", "hi"])
    .parse(new URL(req.url).searchParams.get("language"));
  const type =
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  const ext = formats.get(type);
  check(ext, "Unsupported audio format.", 415);
  check(
    Number(req.headers.get("content-length") ?? 0) <= maximum,
    "Recording too large.",
    413,
  );
  const key = process.env.GROQ_API_KEY;
  check(key, "Voice transcription unavailable.", 503);
  const reader = req.body?.getReader();
  check(reader, "Missing recording.");
  const chunks: ArrayBuffer[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maximum) {
      void reader.cancel();
      throw new Problem("Recording too large.", 413);
    }
    chunks.push(value.slice().buffer);
  }
  check(size > 0, "Missing recording.");
  if (ext === "wav") {
    const pcm = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
    const offset = pcm.indexOf("data", 12);
    check(
      offset >= 0 && pcm.subarray(offset + 8).some((sample) => sample !== 0),
      "No speech detected.",
      422,
    );
  }
  const body = new FormData();
  body.set("file", new Blob(chunks, { type }), "voice." + ext);
  body.set("model", "whisper-large-v3-turbo");
  // Let multilingual Whisper detect code-switching in English/Hinglish mode.
  if (language === "hi") body.set("language", language);
  body.set("prompt", hints[language]);
  body.set("temperature", "0");
  body.set("response_format", "verbose_json");
  try {
    const result = await fetch(
      "https://api.groq.com/openai/v1/audio/transcriptions",
      {
        method: "POST",
        headers: { Authorization: "Bearer " + key },
        body,
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(15000)]),
      },
    );
    check(
      result.ok,
      "Voice transcription unavailable.",
      result.status === 429 ? 429 : 503,
    );
    const data = z
      .object({
        text: z.string(),
        segments: z
          .array(
            z.object({
              no_speech_prob: z.number().optional(),
              avg_logprob: z.number().optional(),
            }),
          )
          .optional(),
      })
      .parse(await result.json());
    const text = data.text.trim();
    check(
      text.length > 0 &&
        text !== hints[language] &&
        !data.segments?.every((s) => (s.no_speech_prob ?? 0) > 0.8),
      "No speech detected.",
      422,
    );
    check(text.length <= 1500, "Please record a shorter message.", 413);
    const review = data.segments?.some(
      (s) => (s.avg_logprob ?? 0) < -1 || (s.no_speech_prob ?? 0) > 0.6,
    );
    return review ? { text, review: true } : { text };
  } catch (e) {
    if (e instanceof Problem) throw e;
    throw new Problem("Voice transcription unavailable.", 503);
  }
}
