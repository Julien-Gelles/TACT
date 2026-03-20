import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createProxyMiddleware } from "http-proxy-middleware";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = Number(process.env.PORT || 5173);

const distPath = path.join(__dirname, "dist");

app.use(
  "/api",
  createProxyMiddleware({
    target: "http://back:3001",
    changeOrigin: true,
  }),
);

app.use(express.static(distPath));

app.get("*", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(port, () => {
  console.log(`Frontend server running on http://localhost:${port}`);
});

