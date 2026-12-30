# Sapna AI Video Studio

A fresh Render-ready starter for an AI video studio. The app provides a simple web interface and a server-side Gemini integration. API keys stay on the server and must never be committed to GitHub.

## Run locally

1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Set `GEMINI_API_KEY` in your environment (never paste it into source code).
4. Run `npm start` and open `http://localhost:3000`.

## Deploy on Render

Create a new Blueprint from this repository and set `GEMINI_API_KEY` in the Render Environment tab. The included `render.yaml` configures the service.

## Video generation status

The interface is a clean starting point. Video-generation availability depends on the models enabled for the supplied Google API key and the current Google API product/region. The server reports provider errors rather than pretending a video was created. Check Google's current model access and billing before generating; video generation may incur charges.
