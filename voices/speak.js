// Runs as its own process, so making speech never holds up the page.
// One JSON request per line in, one JSON reply per line out.
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { env } from "@huggingface/transformers";
import { KokoroTTS } from "kokoro-js";

env.cacheDir = fileURLToPath(new URL("models", import.meta.url));
const load = () => KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });
if (process.argv[2] === "--fetch") { await load(); console.log("Voices are ready."); process.exit(); }

const tts = await load();
for await (const line of createInterface({ input: process.stdin })) {
  const { voice, speed, text } = JSON.parse(line);
  try {
    const { audio, sampling_rate: rate } = await tts.generate(text, { voice, speed });
    const pcm = Int16Array.from(audio, (x) => Math.max(-1, Math.min(1, x)) * 32767);
    process.stdout.write(JSON.stringify({ rate, pcm: Buffer.from(pcm.buffer).toString("base64") }) + "\n");
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: String(e?.message ?? e) }) + "\n");
  }
}
