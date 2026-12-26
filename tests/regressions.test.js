import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { withStagedFiles, writeJsonAtomically } from "../file-transactions.js";
import {
  animateGifFrames,
  assetUrl,
  getGifBackgroundColor,
  loadTextureFromObjectURL,
} from "../image-utils.js";
import {
  deleteSupabaseObject,
  getSupabaseConfig,
  uploadSupabaseObject,
} from "../supabase-storage.js";

class FakeContext {
  constructor(canvas, operations) {
    this.canvas = canvas;
    this.operations = operations;
  }

  clearRect(...args) {
    this.operations.push({ type: "clearRect", canvas: this.canvas, args });
  }

  fillRect(...args) {
    this.operations.push({
      type: "fillRect",
      canvas: this.canvas,
      color: this.fillStyle,
      args,
    });
  }

  drawImage(source, ...args) {
    this.operations.push({ type: "drawImage", canvas: this.canvas, source, args });
  }

  putImageData(imageData, ...args) {
    this.operations.push({ type: "putImageData", canvas: this.canvas, imageData, args });
  }
}

class FakeCanvas {
  constructor(operations) {
    this.operations = operations;
    this.width = 0;
    this.height = 0;
    this.context = new FakeContext(this, operations);
  }

  getContext() {
    return this.context;
  }
}

function setupGif(frames, options = {}) {
  const operations = [];
  const canvas = new FakeCanvas(operations);
  canvas.width = 4;
  canvas.height = 4;
  const texture = { userData: {}, needsUpdate: false };
  const callbacks = [];
  animateGifFrames(frames, canvas, texture, {
    ...options,
    createCanvas: () => new FakeCanvas(operations),
    ImageDataConstructor: class {
      constructor(data, width, height) {
        Object.assign(this, { data, width, height });
      }
    },
    requestAnimationFrame: (callback) => callbacks.push(callback),
  });
  return {
    operations,
    canvas,
    texture,
    tick: (now) => callbacks.shift()(now),
  };
}

function frame({ left = 0, top = 0, width = 1, height = 1, disposalType = 1 } = {}) {
  return {
    delay: 10,
    disposalType,
    dims: { left, top, width, height },
    patch: new Uint8ClampedArray(width * height * 4),
  };
}

async function availablePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve, reject) => probe.close((error) => (error ? reject(error) : resolve())));
  return port;
}

async function waitForServer(child, url) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) throw new Error("Test server exited before becoming ready");
    try {
      const response = await fetch(`${url}/api/config`);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Test server did not become ready");
}

test("failed config write restores staged photos", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "xmas-photos-"));
  const photoPath = path.join(directory, "old.jpg");
  await fs.writeFile(photoPath, "original photo");

  try {
    await assert.rejects(
      withStagedFiles(directory, ["old.jpg"], async () => {
        throw new Error("simulated config write failure");
      }),
      /simulated config write failure/
    );
    assert.equal(await fs.readFile(photoPath, "utf8"), "original photo");
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("failed config write restores removed photos and deletes newly uploaded files", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "xmas-file-rollback-"));
  const removedPath = path.join(directory, "removed.jpg");
  const uploadedPath = path.join(directory, "uploaded.jpg");
  await fs.writeFile(removedPath, "preserve this photo");
  await fs.writeFile(uploadedPath, "discard this upload");

  try {
    await assert.rejects(
      withStagedFiles(
        directory,
        ["removed.jpg"],
        async () => {
          throw new Error("simulated config write failure");
        },
        ["uploaded.jpg"]
      ),
      /simulated config write failure/
    );
    assert.equal(await fs.readFile(removedPath, "utf8"), "preserve this photo");
    await assert.rejects(fs.access(uploadedPath));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("config API removes photos on commit and restores them on write failure", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "xmas-server-"));
  const photoDirectory = path.join(directory, "assets", "photos");
  const configPath = path.join(directory, "config.json");
  const oldPhotoPath = path.join(photoDirectory, "old.jpg");
  const keptPhotoPath = path.join(photoDirectory, "keep.jpg");
  await fs.mkdir(photoDirectory, { recursive: true });
  await fs.writeFile(oldPhotoPath, "original photo");
  await fs.writeFile(keptPhotoPath, "keep this photo");
  await fs.writeFile(
    configPath,
    JSON.stringify({ photos: ["assets/photos/old.jpg"] })
  );
  const videoPath = path.join(photoDirectory, "clip.mp4");
  await fs.writeFile(videoPath, Buffer.from([0, 1, 2, 3, 4, 5]));
  await fs.copyFile(new URL("../server.js", import.meta.url), path.join(directory, "server.js"));
  await fs.copyFile(
    new URL("../file-transactions.js", import.meta.url),
    path.join(directory, "file-transactions.js")
  );
  await fs.copyFile(
    new URL("../supabase-storage.js", import.meta.url),
    path.join(directory, "supabase-storage.js")
  );
  await fs.writeFile(path.join(directory, "package.json"), '{"type":"module"}');

  const port = await availablePort();
  const url = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(directory, "server.js")], {
    cwd: directory,
    env: { ...process.env, PORT: String(port), NO_OPEN: "1" },
    stdio: "ignore",
  });

  try {
    await waitForServer(child, url);
    await fs.writeFile(
      configPath,
      JSON.stringify({ photos: ["assets/photos/old.jpg", "assets/photos/clip.mp4"] })
    );
    const configWithVideo = await fetch(`${url}/api/config`);
    assert.deepEqual((await configWithVideo.json()).photos, [
      "assets/photos/old.jpg",
      "assets/photos/clip.mp4",
      "assets/photos/keep.jpg",
    ]);
    const videoResponse = await fetch(`${url}/assets/photos/clip.mp4`, {
      headers: { Range: "bytes=0-3" },
    });
    assert.equal(videoResponse.status, 206);
    assert.match(videoResponse.headers.get("content-type"), /^video\/mp4/);
    assert.deepEqual(Buffer.from(await videoResponse.arrayBuffer()), Buffer.from([0, 1, 2, 3]));
    await fs.rm(videoPath);

    const invalidConfig = "{invalid json";
    await fs.writeFile(configPath, invalidConfig);
    const invalidRead = await fetch(`${url}/api/config`);
    assert.equal(invalidRead.status, 500);
    assert.equal(await fs.readFile(configPath, "utf8"), invalidConfig);

    await fs.writeFile(
      configPath,
      JSON.stringify({ photos: ["assets/photos/old.jpg", "assets/photos/keep.jpg"] })
    );
    const saved = await fetch(`${url}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photos: [], removedPhotos: ["old.jpg"] }),
    });
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json()).photos, ["assets/photos/keep.jpg"]);
    await assert.rejects(fs.access(oldPhotoPath));
    assert.equal(await fs.readFile(keptPhotoPath, "utf8"), "keep this photo");

    const remotePhoto =
      "https://example.supabase.co/storage/v1/object/public/xmas-photos/photos/memory.jpg";
    const savedRemotePhoto = await fetch(`${url}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photos: [remotePhoto], removedPhotos: ["keep.jpg"] }),
    });
    assert.equal(savedRemotePhoto.status, 200);
    assert.deepEqual((await savedRemotePhoto.json()).photos, [remotePhoto]);
    await assert.rejects(fs.access(keptPhotoPath));

    const restorePhotoPath = path.join(photoDirectory, "restore.jpg");
    await fs.writeFile(restorePhotoPath, "keep this photo");
    await fs.rm(configPath);
    await fs.mkdir(configPath);

    const failedSave = await fetch(`${url}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photos: [], removedPhotos: ["restore.jpg"] }),
    });
    assert.equal(failedSave.status, 500);
    assert.equal(await fs.readFile(restorePhotoPath, "utf8"), "keep this photo");

    const uploadId = "123e4567-e89b-12d3-a456-426614174000";
    const uploadResponse = await fetch(
      `${url}/api/photos?name=uploaded.jpg&uploadId=${uploadId}`,
      { method: "POST", body: "new upload" }
    );
    assert.equal(uploadResponse.status, 200);
    const uploadedPhotoPath = path.join(photoDirectory, "uploaded.jpg");
    assert.equal((await uploadResponse.json()).uploadId, uploadId);
    const failedSaveWithUpload = await fetch(`${url}/api/config`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uploadIds: [uploadId] }),
    });
    assert.equal(failedSaveWithUpload.status, 500);
    await assert.rejects(fs.access(uploadedPhotoPath));
    assert.equal(await fs.stat(configPath).then((stat) => stat.isDirectory()), true);

    const cancellableUploadId = "123e4567-e89b-12d3-a456-426614174001";
    const cancellableUpload = await fetch(
      `${url}/api/photos?name=cancel.jpg&uploadId=${cancellableUploadId}`,
      { method: "POST", body: "cancel this upload" }
    );
    assert.equal(cancellableUpload.status, 200);
    const cancelled = await fetch(`${url}/api/uploads?id=${cancellableUploadId}`, {
      method: "DELETE",
    });
    assert.equal(cancelled.status, 200);
    await assert.rejects(fs.access(path.join(photoDirectory, "cancel.jpg")));
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("config replacement is atomic and leaves no temporary file", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "xmas-config-"));
  const configPath = path.join(directory, "config.json");
  const tempPath = path.join(directory, ".config-test.tmp");

  try {
    await fs.writeFile(configPath, '{"previous":true}\n');
    await writeJsonAtomically(configPath, { current: true }, tempPath);
    assert.deepEqual(JSON.parse(await fs.readFile(configPath, "utf8")), { current: true });
    await assert.rejects(fs.access(tempPath));
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("GIF partial frames composite without clearing prior pixels", () => {
  const gif = setupGif([frame({ width: 4, height: 4 }), frame({ left: 2, top: 1 })]);
  gif.tick(100);
  gif.tick(200);

  const canvasOperations = gif.operations.filter((operation) => operation.canvas === gif.canvas);
  assert.equal(canvasOperations.filter((operation) => operation.type === "drawImage").length, 2);
  assert.equal(canvasOperations.some((operation) => operation.type === "putImageData"), false);
  assert.equal(canvasOperations.some((operation) => operation.type === "clearRect"), false);
  assert.equal(gif.texture.needsUpdate, true);
});

test("GIF disposal methods clear or restore the previous frame", () => {
  const disposalTwo = setupGif([
    frame({ left: 1, top: 2, width: 2, height: 1, disposalType: 2 }),
    frame(),
  ], { backgroundColor: "rgb(12, 34, 56)" });
  disposalTwo.tick(100);
  disposalTwo.tick(200);
  assert.ok(
    disposalTwo.operations.some(
      (operation) =>
        operation.canvas === disposalTwo.canvas &&
        operation.type === "fillRect" &&
        operation.color === "rgb(12, 34, 56)" &&
        operation.args.join(",") === "1,2,2,1"
    )
  );

  const disposalThree = setupGif([frame({ disposalType: 3 }), frame()]);
  disposalThree.tick(100);
  disposalThree.tick(200);
  assert.ok(
    disposalThree.operations.some(
      (operation) =>
        operation.canvas === disposalThree.canvas &&
        operation.type === "drawImage" &&
        operation.source !== disposalThree.operations.find(
          (candidate) => candidate.type === "putImageData"
        )?.canvas
    )
  );
});

test("GIF background color comes from the logical screen global color table", () => {
  assert.equal(
    getGifBackgroundColor({
      lsd: {
        backgroundColorIndex: 1,
        gct: { exists: true },
      },
      gct: [[1, 2, 3], [18, 52, 86]],
    }),
    "rgb(18, 52, 86)"
  );
  assert.equal(
    getGifBackgroundColor({ lsd: { backgroundColorIndex: 0, gct: { exists: false } } }),
    null
  );
});

test("remote asset URLs pass through unchanged while local paths are encoded", () => {
  const remoteUrl = "https://example.supabase.co/photos/a%20photo.jpg";
  assert.equal(assetUrl(remoteUrl), remoteUrl);
  assert.equal(assetUrl("assets/photos/a photo.jpg"), "./assets/photos/a%20photo.jpg");
});

test("photo loading runs in bounded batches and preserves photo order", async () => {
  const { loadInBatches } = await import("../image-utils.js");
  const loadedBatches = [];
  let activeLoads = 0;
  let maxActiveLoads = 0;

  await loadInBatches(
    ["first", "second", "third", "fourth", "fifth"],
    2,
    async (photo) => {
      activeLoads += 1;
      maxActiveLoads = Math.max(maxActiveLoads, activeLoads);
      await new Promise((resolve) => setTimeout(resolve, 1));
      activeLoads -= 1;
      return `${photo}-loaded`;
    },
    (batch) => loadedBatches.push(batch)
  );

  assert.equal(maxActiveLoads, 2);
  assert.deepEqual(loadedBatches, [
    ["first-loaded", "second-loaded"],
    ["third-loaded", "fourth-loaded"],
    ["fifth-loaded"],
  ]);

  const stoppedLoads = [];
  await loadInBatches(
    ["one", "two", "three"],
    2,
    async (photo) => {
      stoppedLoads.push(photo);
      return photo;
    },
    () => false
  );
  assert.deepEqual(stoppedLoads, ["one", "two"]);
});

test("Supabase Storage uploads and removes objects with server credentials", async () => {
  const config = getSupabaseConfig({
    SUPABASE_URL: "https://example.supabase.co/",
    SUPABASE_SERVICE_ROLE_KEY: "secret-test-key",
    SUPABASE_BUCKET: "xmas-photos",
  });
  const requests = [];
  const fakeFetch = async (url, options) => {
    requests.push({ url: String(url), options });
    return { ok: true, status: 200, text: async () => "" };
  };

  const publicUrl = await uploadSupabaseObject(
    config,
    "photos/a photo.jpg",
    Buffer.from("jpeg bytes"),
    "image/jpeg",
    fakeFetch
  );
  assert.equal(
    publicUrl,
    "https://example.supabase.co/storage/v1/object/public/xmas-photos/photos/a%20photo.jpg"
  );
  assert.equal(requests[0].options.method, "POST");
  assert.equal(requests[0].options.headers.apikey, "secret-test-key");
  assert.equal(requests[0].options.headers["x-upsert"], "false");

  await deleteSupabaseObject(config, "photos/a photo.jpg", fakeFetch);
  assert.equal(requests[1].options.method, "DELETE");
  assert.deepEqual(JSON.parse(requests[1].options.body), {
    prefixes: ["photos/a photo.jpg"],
  });
});

test("Supabase configuration is optional locally but rejects incomplete credentials", () => {
  assert.equal(getSupabaseConfig({}), null);
  assert.throws(
    () => getSupabaseConfig({ SUPABASE_URL: "https://example.supabase.co" }),
    /SUPABASE_SERVICE_ROLE_KEY/
  );
});

test("image object URLs are revoked after success and failure", async () => {
  const revoked = [];
  const added = [];
  const urlApi = {
    createObjectURL: () => "blob:test-image",
    revokeObjectURL: (url) => revoked.push(url),
  };
  const texture = {};

  assert.equal(
    await loadTextureFromObjectURL({}, async () => texture, (loaded) => added.push(loaded), urlApi),
    texture
  );
  assert.deepEqual(added, [texture]);
  assert.deepEqual(revoked, ["blob:test-image"]);

  await assert.rejects(
    loadTextureFromObjectURL({}, async () => {
      throw new Error("simulated image decode failure");
    }, () => {}, urlApi),
    /simulated image decode failure/
  );
  assert.deepEqual(revoked, ["blob:test-image", "blob:test-image"]);
});

test("startup shows progress and defers optional media libraries", async () => {
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.match(html, /id="loader-percent"/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /function setLoadingProgress/);
  assert.match(html, /function animateLoadingProgress\(/);
  assert.match(html, /const MIN_LOADER_DISPLAY_MS = 2500/);
  assert.match(html, /await waitForLoadingProgress\(\)/);
  assert.match(html, /await waitForMinimumLoaderTime\(\)/);
  assert.match(html, /<audio id="bg-music" loop autoplay preload="auto"><\/audio>/);
  assert.match(html, /const PHOTO_LOAD_BATCH_SIZE = 3;/);
  assert.match(html, /await loadInBatches\(/);
  assert.match(
    html,
    /p\.mesh\.traverse\(\(o\) => \{[\s\S]*?o\.geometry\?\.dispose\?\.\(\);\s*\}\);/
  );
  assert.match(html, /await import\(\s*["']@mediapipe\/tasks-vision["']\s*\)/);
  assert.match(html, /await import\("gifuct-js"\)/);
  assert.match(html, /await import\("three\/addons\/loaders\/GLTFLoader\.js"\)/);
  assert.doesNotMatch(html, /^\s*import\s+.*(?:@mediapipe|gifuct-js|GLTFLoader)/m);
});

test("public deployment publishes the static Happy New Year project", async () => {
  const workflow = await fs.readFile(
    new URL("../.github/workflows/pages.yml", import.meta.url),
    "utf8"
  );

  assert.match(workflow, /name: Deploy site to GitHub Pages/);
  assert.match(workflow, /cp index\.html config\.json site\//);
  assert.match(workflow, /cp image-utils\.js site\//);
  assert.match(workflow, /cp -R assets site\/assets/);
  assert.match(workflow, /include-hidden-files:\s*true/);
  assert.doesNotMatch(workflow, /password|pages-disabled|retirement notice/i);
  await assert.rejects(fs.access(new URL("../functions/_middleware.js", import.meta.url)), {
    code: "ENOENT",
  });
});

test("welcome text identifies Happy New Year 2027 without Christmas greetings", async () => {
  const [html, config, server] = await Promise.all([
    fs.readFile(new URL("../index.html", import.meta.url), "utf8"),
    fs.readFile(new URL("../config.json", import.meta.url), "utf8"),
    fs.readFile(new URL("../server.js", import.meta.url), "utf8"),
  ]);

  assert.match(html, /family=Montserrat:wght@400;500;600;700;800/);
  assert.match(html, /font-family: "Montserrat", Arial, sans-serif/);
  assert.match(html, /color: #fff6b0/);
  assert.match(html, /rgba\(255, 252, 205, 0\.95\)/);
  assert.match(html, /<title>Happy New Year 2027<\/title>/);
  assert.match(html, /class="title-copy" data-text="HAPPY NEW YEAR 2027">HAPPY NEW YEAR 2027<\/span>/);
  assert.doesNotMatch(html, /Christmas|MERRY CHRISTMAS/i);
  assert.match(config, /"wish": "Wishing you a bright and joyful New Year 2027\."/);
  assert.match(server, /wish: "Wishing you a bright and joyful New Year 2027\."/);
});

test("fireworks launch behind the tree and use varied burst patterns", async () => {
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.match(html, /const FIREWORK_PATTERNS = \["peony", "ring", "double-ring", "willow", "starburst"\]/);
  assert.match(html, /stage: "launch"/);
  assert.match(html, /stage: "burst"/);
  assert.match(html, /new THREE\.Line\(/);
  assert.match(html, /fireworkTexture = new THREE\.CanvasTexture\(canvasGlow\)/);
  assert.match(html, /createRadialGradient\(32, 32, 1, 32, 32, 32\)/);
  assert.match(html, /scene\.add\(fireworksGroup\)/);
});

test("moon uses NASA color and LOLA elevation maps", async () => {
  const [html, readme, colorMap, elevationMap] = await Promise.all([
    fs.readFile(new URL("../index.html", import.meta.url), "utf8"),
    fs.readFile(new URL("../README.md", import.meta.url), "utf8"),
    fs.stat(new URL("../assets/moon-color-nasa.jpg", import.meta.url)),
    fs.stat(new URL("../assets/moon-elevation-nasa.jpg", import.meta.url)),
  ]);

  assert.ok(colorMap.size > 0);
  assert.ok(elevationMap.size > 0);
  assert.match(html, /moon-color-nasa\.jpg/);
  assert.match(html, /moon-elevation-nasa\.jpg/);
  assert.match(html, /displacementMap:\s*elevation/);
  assert.match(html, /bumpMap:\s*elevation/);
  assert.match(readme, /NASA CGI Moon Kit/);
});

test("featured photo opens in a dismissible viewer", async () => {
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");
  const photo = await fs.stat(new URL("../assets/kin-cha-na-group.jpeg", import.meta.url));

  assert.ok(photo.size > 0);
  assert.match(
    html,
    /<h1>\s*<span class="title-copy" data-text="HAPPY NEW YEAR 2027">HAPPY NEW YEAR 2027<\/span>\s*<\/h1>/
  );
  assert.match(html, /id="featured-photo"[^>]*aria-haspopup="dialog"/);
  assert.match(html, /id="featured-photo-viewer" hidden role="dialog" aria-modal="true"/);
  assert.match(html, /photoViewer\.hidden = false/);
  assert.match(html, /event\.target === photoViewer/);
  assert.match(html, /event\.key === "Escape"/);
});

test("photos on the tree open in the viewer on click without treating drags as clicks", async () => {
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.match(html, /id="photo-viewer-canvas" hidden/);
  assert.match(html, /group\.userData\.photoTexture = texture/);
  assert.match(html, /const photoRaycaster = new THREE\.Raycaster\(\)/);
  assert.match(html, /function openTreePhotoAt\(event\)/);
  assert.match(
    html,
    /intersectObjects\(\s*photoMeshGroup\.children,\s*true\s*\)/
  );
  assert.match(html, /photoViewerCanvasContext\.drawImage\(texture\.image/);
  assert.match(html, /clickDistance < 8/);
  assert.match(html, /const photoBack = new THREE\.Mesh\(photoGeo, photoMat\)/);
  assert.match(html, /photoBack\.position\.z = -0\.04/);
  assert.match(html, /photoBack\.rotation\.y = Math\.PI/);
  assert.match(html, /group\.add\(photoBack\)/);
});

test("tree photos are positioned outside the foliage at their actual height", async () => {
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.match(
    html,
    /const photoT = THREE\.MathUtils\.clamp\(\(photoY \+ halfH\) \/ h, 0, 1\)/
  );
  assert.match(
    html,
    /const photoRadius =\s*CONFIG\.particles\.treeRadius \* \(1 - photoT\) \+\s*1\.2 \+\s*Math\.random\(\) \* 0\.8/
  );
  assert.match(
    html,
    /this\.posTree\.set\(\s*Math\.cos\(angle\) \* photoRadius,\s*photoY,\s*Math\.sin\(angle\) \* photoRadius\s*\)/
  );
});

test("new memory photos and videos are present in the tree photo configuration", async () => {
  const names = [
    "photo_2026-11-15_09-17-59.jpg",
    "IMG_20241115_234326.jpg",
    "photo_2026-10-31_00-58-51.jpg",
    "Bình Trọc hà đông 2.mp4",
    "699873924_2210926319739408_8094223941709219772_n.jpg",
    "472082161_951160649764166_6975922529673642612_n.jpg",
    "708951436_987364203843335_8656466131644240510_n.jpg",
    "image_20261108_224137.mp4",
    ".trashed-1790611826-IMG_20241103_205126.jpg",
    ".trashed-1790611826-received_2065590690616390.jpeg",
    "photo_2026-11-15_02-02-41.jpg",
  ];
  const config = JSON.parse(await fs.readFile(new URL("../config.json", import.meta.url), "utf8"));
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");
  const server = await fs.readFile(new URL("../server.js", import.meta.url), "utf8");

  for (const name of names) {
    assert.ok(config.photos.includes(`assets/photos/${name}`), `${name} is configured`);
    const photo = await fs.stat(new URL(`../assets/photos/${encodeURIComponent(name)}`, import.meta.url));
    assert.ok(photo.size > 0, `${name} is not empty`);
  }
  assert.match(html, /new THREE\.VideoTexture\(video\)/);
  assert.match(html, /function loadVideoTexture\(/);
  assert.match(server, /"\.mp4": "video\/mp4"/);
});