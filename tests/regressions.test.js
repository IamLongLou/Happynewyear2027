import assert from "node:assert/strict";
import fs from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { withStagedFiles, writeJsonAtomically } from "../file-transactions.js";
import { animateGifFrames, getGifBackgroundColor, loadTextureFromObjectURL } from "../image-utils.js";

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
  await fs.copyFile(new URL("../server.js", import.meta.url), path.join(directory, "server.js"));
  await fs.copyFile(
    new URL("../file-transactions.js", import.meta.url),
    path.join(directory, "file-transactions.js")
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

test("static hosting skips the config API and falls back to config.json", async () => {
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = html.indexOf("async function loadConfig()");
  const end = html.indexOf("function subtitleText()", start);
  const loadConfig = html.slice(start, end);

  assert.match(
    loadConfig,
    /if \(\["localhost", "127\.0\.0\.1"\]\.includes\(window\.location\.hostname\)\)/
  );
  assert.match(loadConfig, /fetch\("\.\/config\.json"/);
});

test("tree rotation supports touch pointers without requesting camera access", async () => {
  const html = await fs.readFile(new URL("../index.html", import.meta.url), "utf8");

  assert.match(html, /#canvas-container canvas\s*\{[^}]*touch-action:\s*none/s);
  assert.match(html, /canvas\.addEventListener\("pointermove"/);
  assert.doesNotMatch(html, /getUserMedia|initMediaPipe|@mediapipe\/tasks-vision/);
});