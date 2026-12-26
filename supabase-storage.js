import fs from "node:fs/promises";
import path from "node:path";

export async function loadLocalEnvFile(filePath) {
  let contents;
  try {
    contents = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const line of contents.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z\d_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!match || process.env[match[1]] !== undefined) continue;

    let value = match[2];
    if ((value.startsWith("\"") && value.endsWith("\"")) || (value.startsWith("'") && value.endsWith("'")))
      value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    process.env[match[1]] = value;
  }
}

export function getSupabaseConfig(env = process.env) {
  const url = env.SUPABASE_URL?.trim();
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url && !serviceRoleKey) return null;
  if (!url || !serviceRoleKey) {
    const missing = !url ? "SUPABASE_URL" : "SUPABASE_SERVICE_ROLE_KEY";
    throw Object.assign(new Error(`Thiếu biến môi trường ${missing}`), { status: 503 });
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(url);
  } catch {
    throw Object.assign(new Error("SUPABASE_URL không hợp lệ"), { status: 503 });
  }
  if (parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password || parsedUrl.pathname !== "/")
    throw Object.assign(new Error("SUPABASE_URL phải là URL HTTPS gốc của dự án"), { status: 503 });

  const bucket = env.SUPABASE_BUCKET?.trim() || "xmas-photos";
  if (!/^[a-z0-9][a-z0-9._-]{0,62}$/.test(bucket))
    throw Object.assign(new Error("SUPABASE_BUCKET không hợp lệ"), { status: 503 });

  return { url: parsedUrl.origin, serviceRoleKey, bucket };
}

function encodeObjectPath(objectPath) {
  const parts = String(objectPath).split("/");
  if (!parts.length || parts.some((part) => !part || part === "." || part === ".."))
    throw new Error("Đường dẫn object Supabase không hợp lệ");
  return parts.map(encodeURIComponent).join("/");
}

function storageHeaders(config, contentType) {
  return {
    apikey: config.serviceRoleKey,
    Authorization: `Bearer ${config.serviceRoleKey}`,
    ...(contentType ? { "Content-Type": contentType } : {}),
  };
}

async function throwStorageError(operation, response) {
  const details = await response.text().catch(() => "");
  const error = new Error(
    `${operation} Supabase Storage thất bại (${response.status})${details ? `: ${details}` : ""}`
  );
  error.status = response.status;
  throw error;
}

export async function uploadSupabaseObject(config, objectPath, data, contentType, fetchImpl = fetch) {
  const encodedPath = encodeObjectPath(objectPath);
  const response = await fetchImpl(
    `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}/${encodedPath}`,
    {
      method: "POST",
      headers: { ...storageHeaders(config, contentType), "x-upsert": "false" },
      body: data,
    }
  );
  if (!response.ok) await throwStorageError("Tải ảnh lên", response);
  return `${config.url}/storage/v1/object/public/${encodeURIComponent(config.bucket)}/${encodedPath}`;
}

export async function deleteSupabaseObject(config, objectPath, fetchImpl = fetch) {
  const response = await fetchImpl(
    `${config.url}/storage/v1/object/${encodeURIComponent(config.bucket)}`,
    {
      method: "DELETE",
      headers: { ...storageHeaders(config, "application/json") },
      body: JSON.stringify({ prefixes: [String(objectPath)] }),
    }
  );
  if (!response.ok) await throwStorageError("Xóa ảnh khỏi", response);
}

export function localEnvPath(projectRoot) {
  return path.join(projectRoot, ".env");
}