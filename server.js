import express from "express";
import { GoogleGenAI } from "@google/genai";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

app.get("/api/health", (_req, res) => res.json({ ok: true, app: "Sapna AI Video Studio", configured: Boolean(process.env.GEMINI_API_KEY) }));

app.post("/api/generate", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) return res.status(400).json({ error: "Please enter a video prompt." });
  if (prompt.length > 4000) return res.status(400).json({ error: "Prompt must be 4,000 characters or fewer." });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: "Add GEMINI_API_KEY in Render Environment before generating." });

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const model = String(req.body?.model || "veo-3.1-fast-generate-001");
    const aspectRatio = req.body?.aspectRatio === "16:9" ? "16:9" : "9:16";
    const durationSeconds = [4, 6, 8].includes(Number(req.body?.durationSeconds)) ? Number(req.body.durationSeconds) : 8;
    const operation = await ai.models.generateVideos({
      model,
      prompt,
      config: { numberOfVideos: 1, aspectRatio, durationSeconds }
    });
    res.status(202).json({
      accepted: true,
      message: "Google accepted the video-generation request. Check the returned operation status using the provider's operation API.",
      operationName: operation.name || null,
      done: Boolean(operation.done),
      note: "Generation is asynchronous. This starter currently submits the request; job persistence and downloadable MP4 delivery are the next implementation step."
    });
  } catch (error) {
    console.error("Video generation error:", error?.message || error);
    res.status(502).json({ error: error?.message || "Video generation provider request failed." });
  }
});

app.listen(port, () => console.log(`Sapna AI Video Studio listening on ${port}`));
