import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { writeJsonAtomically } from "./file-transactions.js";
import {
  deleteSupabaseObject,
  getSupabaseConfig,
  loadLocalEnvFile,
  localEnvPath,
  uploadSupabaseObject,
} from "./supabase-storage.js";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = path.join(ROOT, "config.json");
const PHOTO_DIR = path.join(ROOT, "assets", "photos");
const PHOTO_EXT = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".mp4"];
const MIME = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
};

function isRemotePhoto(value) {
  if (typeof value !== "string") return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function main() {
  await loadLocalEnvFile(localEnvPath(ROOT));
  const supabase = getSupabaseConfig();
  if (!supabase) throw new Error("Hãy cấu hình Supabase trong file .env trước khi migrate");

  let config;
  try {
    config = JSON.parse(await fs.readFile(CONFIG_FILE, "utf8"));
  } catch (error) {
    throw new Error("Không đọc được config.json; giữ nguyên ảnh local", { cause: error });
  }
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new Error("config.json phải chứa một object JSON");

  const files = (await fs.readdir(PHOTO_DIR))
    .filter((name) => PHOTO_EXT.includes(path.extname(name).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const fileSet = new Set(files);
  const ordered = [];
  const includedFiles = new Set();
  for (const photo of Array.isArray(config.photos) ? config.photos.map(String) : []) {
    if (isRemotePhoto(photo)) {
      ordered.push({ remoteUrl: photo });
      continue;
    }
    const name = path.basename(photo);
    if (fileSet.has(name) && !includedFiles.has(name)) {
      ordered.push({ name });
      includedFiles.add(name);
    }
  }
  for (const name of files) {
    if (includedFiles.has(name)) continue;
    ordered.push({ name });
  }

  const uploaded = [];
  const remotePhotos = [];
  try {
    for (const photo of ordered) {
      if (photo.remoteUrl) {
        remotePhotos.push(photo.remoteUrl);
        continue;
      }
      const objectPath = `photos/${randomUUID()}-${photo.name}`;
      const publicUrl = await uploadSupabaseObject(
        supabase,
        objectPath,
        await fs.readFile(path.join(PHOTO_DIR, photo.name)),
        MIME[path.extname(photo.name).toLowerCase()]
      );
      uploaded.push(objectPath);
      remotePhotos.push(publicUrl);
      console.log(`Đã upload: ${photo.name}`);
    }

    const tempFile = path.join(ROOT, `.config-${process.pid}-${randomUUID()}.tmp`);
    try {
      await writeJsonAtomically(CONFIG_FILE, { ...config, photos: remotePhotos }, tempFile);
    } finally {
      await fs.rm(tempFile, { force: true }).catch(() => {});
    }
  } catch (error) {
    await Promise.all(
      uploaded.map((objectPath) =>
        deleteSupabaseObject(supabase, objectPath).catch((cleanupError) =>
          console.error(`Không dọn được ảnh Supabase tạm ${objectPath}:`, cleanupError)
        )
      )
    );
    throw error;
  }

  if (process.argv.includes("--delete-local")) {
    const results = await Promise.allSettled(
      files.map((name) => fs.rm(path.join(PHOTO_DIR, name)))
    );
    const failed = results.filter((result) => result.status === "rejected");
    if (failed.length) {
      console.error(`Cấu hình đã chuyển sang Supabase nhưng ${failed.length} ảnh local chưa xóa được.`);
      process.exitCode = 1;
      return;
    }
    console.log(`Đã xóa ${files.length} ảnh local sau khi upload và cập nhật config thành công.`);
  }

  console.log(`Đã lưu ${remotePhotos.length} URL ảnh vào config.json.`);
  if (!process.argv.includes("--delete-local"))
    console.log("Ảnh nguồn vẫn còn local; chạy lại với --delete-local sau khi kiểm tra URL trong config.json.");
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});