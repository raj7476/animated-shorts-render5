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
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { apiVersion: "v1beta" }
  });
}

app.get("/api/health", (_req, res) => res.json({
  ok: true,
  app: "Sapna AI Video Studio",
  configured: Boolean(process.env.GEMINI_API_KEY),
  videoModel: "gemini-omni-1.2-flash"
}));

app.post("/api/generate", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) return res.status(400).json({ error: "Please enter a video prompt." });
  if (prompt.length > 4000) return res.status(400).json({ error: "Prompt must be 4,000 characters or fewer." });
  if (!process.env.GEMINI_API_KEY) return res.status(503).json({ error: "Add GEMINI_API_KEY in Render Environment before generating." });

  try {
    const aspectRatio = req.body?.aspectRatio === "16:9" ? "16:9" : "9:16";
    const duration = [4, 6, 8, 10, 12, 15].includes(Number(req.body?.durationSeconds))
      ? Number(req.body.durationSeconds) : 8;
    const interaction = await getAI().interactions.create({
      model: "gemini-omni-1.2-flash",
      input: prompt,
      response_format: {
        type: "video",
        duration: `${duration}s`,
        resolution: "720p",
        aspect_ratio: aspectRatio
      }
    });

    const videoData = interaction.output_video?.data;
    if (!videoData) {
      const outputVideo = interaction.steps?.find(step => step.type === "model_output")
        ?.content?.find(item => item.type === "video")?.data;
      if (!outputVideo) throw new Error("The model response did not contain an MP4 video. Check that your API key has video-generation access and quota.");
      await fs.mkdir(videoDir, { recursive: true });
      const jobId = randomUUID();
      const videoPath = path.join(videoDir, `${jobId}.mp4`);
      await fs.writeFile(videoPath, Buffer.from(outputVideo, "base64"));
      jobs.set(jobId, { status: "completed", createdAt: new Date().toISOString(), videoPath });
      return res.status(200).json({ jobId, status: "completed", downloadUrl: `/api/jobs/${jobId}/download` });
    }

    await fs.mkdir(videoDir, { recursive: true });
    const jobId = randomUUID();
    const videoPath = path.join(videoDir, `${jobId}.mp4`);
    await fs.writeFile(videoPath, Buffer.from(videoData, "base64"));
    jobs.set(jobId, { status: "completed", createdAt: new Date().toISOString(), videoPath });
    res.status(200).json({ jobId, status: "completed", downloadUrl: `/api/jobs/${jobId}/download` });
  } catch (error) {
    console.error("Gemini Omni video generation error:", error?.message || error);
    const message = error?.message || "Video generation failed.";
    res.status(502).json({ error: message });
  }
});

app.get("/api/jobs/:jobId", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job) return res.status(404).json({ error: "Job not found. It may have expired after a server restart." });
  res.json({
    jobId: req.params.jobId,
    status: job.status,
    createdAt: job.createdAt,
    downloadUrl: job.status === "completed" ? `/api/jobs/${req.params.jobId}/download` : null
  });
});

app.get("/api/jobs/:jobId/download", (req, res) => {
  const job = jobs.get(req.params.jobId);
  if (!job?.videoPath || job.status !== "completed") return res.status(404).json({ error: "Video is not ready for download." });
  res.download(job.videoPath, `sapna-video-${req.params.jobId}.mp4`);
});

app.listen(port, () => console.log(`Sapna AI Video Studio listening on ${port}`));
