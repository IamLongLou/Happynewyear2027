// Server local phục vụ Settings; ảnh có thể upload lên Supabase nếu .env đã cấu hình.
// Nhạc và nội dung vẫn được lưu trong thư mục dự án.
// Không cần cài thư viện nào: chỉ cần Node.js. Chạy: node server.js
// Server chỉ nghe ở 127.0.0.1 nên máy khác trong mạng không truy cập được.

import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";
import { withStagedFiles, writeJsonAtomically } from "./file-transactions.js";
import {
  deleteSupabaseObject,
  getSupabaseConfig,
  loadLocalEnvFile,
  uploadSupabaseObject,
} from "./supabase-storage.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = path.join(ROOT, "config.json");
const PHOTO_DIR = path.join(ROOT, "assets", "photos");
const MUSIC_DIR = path.join(ROOT, "assets", "music");
const HOST = "127.0.0.1";
const START_PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD = 60 * 1024 * 1024; // 60 MB
const MAX_SUPABASE_UPLOAD = 50 * 1024 * 1024;

const PHOTO_EXT = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4"];
const MUSIC_EXT = [".mp3", ".m4a", ".ogg", ".wav", ".aac"];
const pendingUploads = new Map();

const DEFAULT_CONFIG = {
  recipient: "You",
  wish: "Wishing you a bright and joyful New Year 2027.",
  signature: "— With love",
  leafColor: "#20c268",
  music: "assets/music/song1_yihuik.mp3",
  photos: [],
};

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".glb": "model/gltf-binary",
};

// ---------- helpers ----------
const sortNames = (a, b) => a.localeCompare(b, undefined, { numeric: true });

async function listFiles(dir, exts) {
  await fs.mkdir(dir, { recursive: true });
  const names = await fs.readdir(dir);
  return names.filter((n) => exts.includes(path.extname(n).toLowerCase())).sort(sortNames);
}

function cleanName(raw, exts) {
  const base = path.basename(String(raw || "")).normalize("NFC");
  const ext = path.extname(base).toLowerCase();
  if (!exts.includes(ext)) return null;
  const stem = base
    .slice(0, -ext.length)
    .replace(/[^\p{L}\p{N}._ -]+/gu, "_")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, 80);
  return (stem || "file") + ext;
}

async function uniqueName(dir, name) {
  const ext = path.extname(name);
  const stem = name.slice(0, -ext.length);
  let candidate = name;
  for (let i = 2; ; i++) {
    try {
      await fs.access(path.join(dir, candidate));
      candidate = `${stem} (${i})${ext}`;
    } catch {
      return candidate;
    }
  }
}

function insideDir(dir, name) {
  const full = path.resolve(dir, name);
  return full.startsWith(dir + path.sep) ? full : null;
}

function isHexColor(v) {
  return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);
}

function isRemotePhoto(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function removePendingUpload(upload) {
  if (upload.provider === "supabase") {
    await deleteSupabaseObject(getSupabaseConfig(), upload.objectPath);
  } else {
    await fs.rm(path.join(upload.dir, upload.name), { force: true });
  }
}

async function readConfig() {
  let contents;
  try {
    contents = await fs.readFile(CONFIG_FILE, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  let saved = {};
  if (contents !== undefined) {
    try {
      saved = JSON.parse(contents);
    } catch (error) {
      throw Object.assign(new Error("config.json không phải JSON hợp lệ", { cause: error }), {
        status: 500,
      });
    }
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) {
      throw Object.assign(new Error("config.json phải chứa một object JSON"), { status: 500 });
    }
  }
  const cfg = { ...DEFAULT_CONFIG };
  for (const k of ["recipient", "wish", "signature", "music"])
    if (typeof saved[k] === "string") cfg[k] = saved[k];
  if (isHexColor(saved.leafColor)) cfg.leafColor = saved.leafColor;

  // Ảnh: giữ URL đã lưu và file local còn tồn tại.
  const onDisk = await listFiles(PHOTO_DIR, PHOTO_EXT);
  const savedPhotos = Array.isArray(saved.photos) ? saved.photos.map(String) : [];
  const kept = [];
  const keptLocalNames = new Set();
  for (const photo of savedPhotos) {
    if (isRemotePhoto(photo)) {
      kept.push(photo);
      continue;
    }
    const name = path.basename(photo);
    if (onDisk.includes(name) && !keptLocalNames.has(name)) {
      kept.push(`assets/photos/${name}`);
      keptLocalNames.add(name);
    }
  }
  const added = getSupabaseConfig()
    ? []
    : onDisk.filter((name) => !keptLocalNames.has(name)).map((name) => `assets/photos/${name}`);
  cfg.photos = [...kept, ...added];

  const songs = await listFiles(MUSIC_DIR, MUSIC_EXT);
  if (cfg.music && !songs.includes(path.basename(cfg.music))) cfg.music = songs[0] ? `assets/music/${songs[0]}` : "";
  return { cfg, songs };
}

async function writeConfig(cfg) {
  const tempFile = path.join(ROOT, `.config-${process.pid}-${randomUUID()}.tmp`);
  try {
    await writeJsonAtomically(CONFIG_FILE, cfg, tempFile);
  } finally {
    await fs.rm(tempFile, { force: true }).catch(() => {});
  }
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_UPLOAD) {
        reject(Object.assign(new Error("File quá lớn (tối đa 60 MB)"), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

// Chỉ nhận yêu cầu ghi từ chính trang này (chặn trang web lạ gửi lén)
function sameOrigin(req) {
  const origin = req.headers.origin;
  return !origin || origin === `http://${req.headers.host}`;
}

// ---------- API ----------
async function handleApi(req, res, url) {
  if (req.method !== "GET" && !sameOrigin(req)) return send(res, 403, { error: "Forbidden" });

  if (url.pathname === "/api/config" && req.method === "GET") {
    const { cfg, songs } = await readConfig();
    await writeConfig(cfg);
    return send(res, 200, { ...cfg, songs, editable: true });
  }

  if (url.pathname === "/api/config" && req.method === "POST") {
    const body = JSON.parse((await readBody(req)).toString("utf8") || "{}");
    const uploadIds = Array.isArray(body.uploadIds)
      ? [...new Set(body.uploadIds.filter((id) => typeof id === "string"))]
      : [];
    const uploads = uploadIds
      .map((id) => {
        const upload = pendingUploads.get(id);
        return upload ? { id, ...upload } : null;
      })
      .filter(Boolean);
    for (const upload of uploads) upload.committing = true;

    try {
      const { cfg, songs } = await readConfig();
      for (const k of ["recipient", "wish", "signature"])
        if (typeof body[k] === "string") cfg[k] = body[k].slice(0, 500);
      if (isHexColor(body.leafColor)) cfg.leafColor = body.leafColor;
      if (body.music === "") cfg.music = "";
      else if (typeof body.music === "string" && songs.includes(path.basename(body.music)))
        cfg.music = `assets/music/${path.basename(body.music)}`;
      const onDisk = await listFiles(PHOTO_DIR, PHOTO_EXT);
      const requestedPhotos = Array.isArray(body.photos) ? body.photos.map(String) : [];
      const requestedLocalNames = new Set(
        requestedPhotos
          .filter((photo) => !isRemotePhoto(photo))
          .map((photo) => path.basename(photo))
          .filter((name) => onDisk.includes(name))
      );
      const removedPhotos = Array.isArray(body.removedPhotos)
        ? [...new Set(body.removedPhotos.map((p) => path.basename(String(p))))].filter(
          (name) =>
            onDisk.includes(name) &&
            PHOTO_EXT.includes(path.extname(name).toLowerCase()) &&
            !requestedLocalNames.has(name)
        )
        : [];
      if (Array.isArray(body.photos)) {
        const removed = new Set(removedPhotos);
        const order = requestedPhotos.filter((photo) =>
          isRemotePhoto(photo)
            ? true
            : onDisk.includes(path.basename(photo)) && !removed.has(path.basename(photo))
        ).map((photo) =>
          isRemotePhoto(photo) ? photo : `assets/photos/${path.basename(photo)}`
        );
        const orderedLocalNames = new Set(
          order.filter((photo) => !isRemotePhoto(photo)).map((photo) => path.basename(photo))
        );
        const rest = onDisk
          .filter((name) => !removed.has(name) && !orderedLocalNames.has(name))
          .map((name) => `assets/photos/${name}`);
        cfg.photos = [...new Set([...order, ...rest])];
      }
      await withStagedFiles(
        PHOTO_DIR,
        removedPhotos,
        () =>
          withStagedFiles(
            MUSIC_DIR,
            [],
            () => writeConfig(cfg),
            uploads
              .filter((upload) => upload.provider === "local" && upload.folder === "music")
              .map((upload) => upload.name)
          ),
        uploads
          .filter((upload) => upload.provider === "local" && upload.folder === "photos")
          .map((upload) => upload.name)
      );
      for (const upload of uploads) pendingUploads.delete(upload.id);
      return send(res, 200, { ...cfg, songs, editable: true });
    } catch (error) {
      await Promise.all(
        uploads.map(async (upload) => {
          upload.committing = false;
          try {
            await removePendingUpload(upload);
            pendingUploads.delete(upload.id);
          } catch (cleanupError) {
            console.error("Không dọn được file tải lên sau khi lưu lỗi:", cleanupError);
          }
        })
      );
      throw error;
    }
  }

  if (url.pathname === "/api/uploads" && req.method === "DELETE") {
    const uploadId = url.searchParams.get("id");
    const upload = pendingUploads.get(uploadId);
    if (!upload) return send(res, 404, { error: "Upload không tồn tại" });
    if (upload.committing) return send(res, 409, { error: "Upload đang được lưu cấu hình" });
    await removePendingUpload(upload);
    pendingUploads.delete(uploadId);
    return send(res, 200, { ok: true });
  }

  const upload = { "/api/photos": [PHOTO_DIR, PHOTO_EXT, "photos"], "/api/music": [MUSIC_DIR, MUSIC_EXT, "music"] }[url.pathname];
  if (upload) {
    const [dir, exts, folder] = upload;
    if (req.method === "POST") {
      const name = cleanName(url.searchParams.get("name"), exts);
      if (!name) return send(res, 400, { error: "Định dạng file không hỗ trợ" });
      const uploadId = url.searchParams.get("uploadId") || randomUUID();
      if (!/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(uploadId))
        return send(res, 400, { error: "Mã upload không hợp lệ" });
      if (pendingUploads.has(uploadId)) return send(res, 409, { error: "Mã upload đã được dùng" });
      const data = await readBody(req);
      if (folder === "photos") {
        const supabase = getSupabaseConfig();
        if (supabase) {
          if (data.length > MAX_SUPABASE_UPLOAD)
            return send(res, 413, { error: "Ảnh Supabase Free tối đa 50 MB mỗi file" });
          const objectPath = `photos/${randomUUID()}-${name}`;
          const publicUrl = await uploadSupabaseObject(
            supabase,
            objectPath,
            data,
            MIME[path.extname(name).toLowerCase()] || "application/octet-stream"
          );
          pendingUploads.set(uploadId, {
            provider: "supabase",
            folder,
            objectPath,
            publicUrl,
            committing: false,
          });
          console.log(`+ Đã tải ảnh lên Supabase: ${name}`);
          return send(res, 200, { path: publicUrl, uploadId });
        }
      }

      await fs.mkdir(dir, { recursive: true });
      const finalName = await uniqueName(dir, name);
      await fs.writeFile(path.join(dir, finalName), data);
      pendingUploads.set(uploadId, {
        provider: "local",
        folder,
        dir,
        name: finalName,
        committing: false,
      });
      console.log(`+ Đã thêm assets/${folder}/${finalName}`);
      return send(res, 200, { path: `assets/${folder}/${finalName}`, uploadId });
    }
    if (req.method === "DELETE") {
      const full = insideDir(dir, path.basename(url.searchParams.get("name") || ""));
      if (!full || !exts.includes(path.extname(full).toLowerCase()))
        return send(res, 400, { error: "Tên file không hợp lệ" });
      await fs.rm(full, { force: true });
      console.log(`- Đã xoá assets/${folder}/${path.basename(full)}`);
      return send(res, 200, { ok: true });
    }
  }

  return send(res, 404, { error: "Not found" });
}

// ---------- static files ----------
async function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel.endsWith("/")) rel += "index.html";
  const full = path.resolve(ROOT, "." + rel);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) return send(res, 403, "Forbidden", "text/plain");
  const isAllowedDotPhoto =
    path.dirname(full) === PHOTO_DIR && PHOTO_EXT.includes(path.extname(full).toLowerCase());
  if ((path.basename(full).startsWith(".") && !isAllowedDotPhoto) || rel.includes("/node_modules/") || full === path.join(ROOT, "server.js"))
    return send(res, 404, "Not found", "text/plain");
  try {
    const stat = await fs.stat(full);
    if (!stat.isFile()) throw new Error("not a file");
    const type = MIME[path.extname(full).toLowerCase()] || "application/octet-stream";
    const range = req.headers.range && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range) {
      // cho phép tua nhạc
      const start = range[1] ? Number(range[1]) : 0;
      const end = range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
      const fh = await fs.open(full);
      const buf = Buffer.alloc(Math.max(0, end - start + 1));
      await fh.read(buf, 0, buf.length, start);
      await fh.close();
      res.writeHead(206, {
        "Content-Type": type,
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": buf.length,
        "Cache-Control": "no-store",
      });
      return res.end(buf);
    }
    res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Accept-Ranges": "bytes", "Cache-Control": "no-store" });
    res.end(await fs.readFile(full));
  } catch {
    send(res, 404, "Not found", "text/plain");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || HOST}`);
  try {
    if (url.pathname.startsWith("/api/")) await handleApi(req, res, url);
    else await serveStatic(req, res, url);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) send(res, err.status || 500, { error: err.message || "Lỗi server" });
  }
});

function openBrowser(url) {
  if (process.env.NO_OPEN) return;
  const cmd =
    process.platform === "win32" ? `start "" "${url}"` : process.platform === "darwin" ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

function listen(port) {
  server.once("error", (err) => {
    if (err.code === "EADDRINUSE" && port < START_PORT + 20) listen(port + 1);
    else {
      console.error("Không mở được server:", err.message);
      process.exit(1);
    }
  });
  server.listen(port, HOST, () => {
    const url = `http://localhost:${port}`;
    console.log("");
    console.log("  🎄 Cây thông đang chạy tại: " + url);
    console.log("  Bấm nút ⚙ trên trang để đổi ảnh, nhạc, lời chúc.");
    console.log("  Đóng cửa sổ này (hoặc Ctrl+C) để tắt.");
    console.log("");
    openBrowser(url);
  });
}

await loadLocalEnvFile(path.join(ROOT, ".env"));
listen(START_PORT);
