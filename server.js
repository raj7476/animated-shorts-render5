import express from "express";
import { GoogleGenAI } from "@google/genai";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

const app = express();
const port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const videoDir = path.join(os.tmpdir(), "sapna-ai-videos");
const jobs = new Map();

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

function getAI() {
  if (!process.env.GEMINI_API_KEY) throw new Error("Add GEMINI_API_KEY in Render Environment.");
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
}

app.get("/api/health", (_req, res) => res.json({
  ok: true,
  app: "Sapna AI Video Studio",
  configured: Boolean(process.env.GEMINI_API_KEY)
}));

app.post("/api/generate", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) return res.status(400).json({ error: "Please enter a video prompt." });
  if (prompt.length > 4000) return res.status(400).json({ error: "Prompt must be 4,000 characters or fewer." });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: "Add GEMINI_API_KEY in Render Environment before generating." });

  try {
    const model = String(req.body?.model || "veo-3.1-fast-generate-001");
    const allowedModels = new Set(["veo-3.1-fast-generate-001", "veo-3.1-generate-001"]);
    if (!allowedModels.has(model)) return res.status(400).json({ error: "Unsupported video model." });
    const aspectRatio = req.body?.aspectRatio === "16:9" ? "16:9" : "9:16";
    const durationSeconds = [4, 6, 8].includes(Number(req.body?.durationSeconds)) ? Number(req.body.durationSeconds) : 8;
    const operation = await getAI().models.generateVideos({
      model,
      source: { prompt },
      config: { numberOfVideos: 1, aspectRatio, durationSeconds }
    });
    const jobId = randomUUID();
    jobs.set(jobId, {
      operation,
      status: operation.done ? "processing" : "processing",
      createdAt: new Date().toISOString(),
      videoPath: null,
      error: null
    });
    res.status(202).json({ jobId, status: "processing", message: "Video request accepted. Keep this page open while it renders." });
  } catch (error) {
    console.error("Video generation submit error:", error?.message || error);
    res.status(502).json({ error: error?.message || "Video generation request failed." });
  }
});

app.get("/api/jobs/:jobId", async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Job not found. It may have expired after a server restart." });
  if (job.status === "processing") {
    try {
      job.operation = await getAI().operations.getVideosOperation({ operation: job.operation });
      if (job.operation.done) {
        const generated = job.operation.response?.generatedVideos?.[0];
        const uri = generated?.video?.uri;
        if (!uri) throw new Error("Google finished the request but did not return a video file.");
        const url = new URL(uri);
        url.searchParams.set("key", process.env.GEMINI_API_KEY);
        const videoResponse = await fetch(url);
        if (!videoResponse.ok) throw new Error("Could not download the generated MP4 from Google.");
        await fs.mkdir(videoDir, { recursive: true });
        const videoPath = path.join(videoDir, `${req.params.jobId}.mp4`);
        await fs.writeFile(videoPath, Buffer.from(await videoResponse.arrayBuffer()));
        job.videoPath = videoPath;
        job.status = "completed";
      }
    } catch (error) {
      job.status = "failed";
      job.error = error?.message || "Video processing failed.";
      console.error("Video job error:", job.error);
    }
  }
  res.json({
    jobId: req.params.jobId,
    status: job.status,
    createdAt: job.createdAt,
    error: job.error,
    downloadUrl: job.status === "completed" ? `/api/jobs/${req.params.jobId}/download` : null
  });
});

app.get("/api/jobs/:jobId/download", async (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job?.videoPath || job.status !== "completed") return res.status(404).json({ error: "Video is not ready for download." });
  res.download(job.videoPath, `sapna-video-${req.params.jobId}.mp4`);
});

app.listen(port, () => console.log(`Sapna AI Video Studio listening on ${port}`));
