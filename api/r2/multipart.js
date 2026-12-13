import {
  abortR2MultipartUpload,
  completeR2MultipartUpload,
  createR2MultipartUpload,
  hasR2Config,
  signR2UploadParts
} from "../../server/r2.js";

const maxUploadBytes = 5 * 1024 * 1024 * 1024;

function safeName(name = "movie.mp4") {
  return name.replace(/[^\w.\-() ]/g, "_").slice(0, 180);
}

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!hasR2Config()) {
    response.status(501).json({ error: "Cloudflare R2 is not configured." });
    return;
  }

  try {
    const body = typeof request.body === "string" ? JSON.parse(request.body) : request.body;
    const action = body?.action;

    if (action === "start") {
      const roomCode = String(body?.roomCode || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      const fileName = safeName(body?.fileName);
      const contentType = body?.contentType || "application/octet-stream";
      const size = Number(body?.size || 0);

      if (!roomCode) {
        response.status(400).json({ error: "Missing room code." });
        return;
      }
      if (!Number.isFinite(size) || size <= 0 || size > maxUploadBytes) {
        response.status(400).json({ error: "Movie must be 5GB or smaller." });
        return;
      }

      const key = `rooms/${roomCode}/${Date.now()}-${fileName}`;
      response.status(200).json(await createR2MultipartUpload({ key, contentType }));
      return;
    }

    if (action === "sign-parts") {
      const { key, uploadId, partNumbers } = body || {};
      if (!key || !uploadId || !Array.isArray(partNumbers) || partNumbers.length === 0) {
        response.status(400).json({ error: "Missing multipart upload parameters." });
        return;
      }
      const urls = await signR2UploadParts({ key, uploadId, partNumbers });
      response.status(200).json({ urls });
      return;
    }

    if (action === "complete") {
      const { key, uploadId, parts } = body || {};
      if (!key || !uploadId || !Array.isArray(parts) || parts.length === 0) {
        response.status(400).json({ error: "Missing multipart completion parameters." });
        return;
      }
      response.status(200).json(await completeR2MultipartUpload({ key, uploadId, parts }));
      return;
    }

    if (action === "abort") {
      const { key, uploadId } = body || {};
      await abortR2MultipartUpload({ key, uploadId });
      response.status(200).json({ ok: true });
      return;
    }

    response.status(400).json({ error: "Invalid multipart action." });
  } catch (error) {
    response.status(400).json({ error: error.message });
  }
}
