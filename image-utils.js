export async function loadTextureFromObjectURL(file, loadTexture, addPhoto, urlApi = URL) {
  const objectUrl = urlApi.createObjectURL(file);
  try {
    const texture = await loadTexture(objectUrl);
    addPhoto(texture);
    return texture;
  } finally {
    urlApi.revokeObjectURL(objectUrl);
  }
}

export async function loadInBatches(items, batchSize, loadItem, onBatchLoaded = () => {}) {
  if (!Number.isInteger(batchSize) || batchSize < 1)
    throw new RangeError("batchSize must be a positive integer");

  for (let index = 0; index < items.length; index += batchSize) {
    const batch = items.slice(index, index + batchSize);
    const results = await Promise.all(batch.map((item) => loadItem(item)));
    if ((await onBatchLoaded(results, index)) === false) return;
  }
}

export function assetUrl(resourcePath) {
  const value = String(resourcePath);
  if (/^https:\/\//i.test(value)) return value;
  return "./" + value.replace(/^\.?\//, "").split("/").map(encodeURIComponent).join("/");
}

export function getGifBackgroundColor(gif) {
  const logicalScreen = gif?.lsd;
  const colorTable = gif?.gct?.colors || gif?.gct || logicalScreen?.gct?.colors || logicalScreen?.gct;
  const color = colorTable?.[logicalScreen?.backgroundColorIndex];
  if (!color) return null;

  const channels = Array.isArray(color)
    ? color
    : [color.r, color.g, color.b];
  if (
    channels.length < 3 ||
    channels.slice(0, 3).some((channel) => !Number.isInteger(channel) || channel < 0 || channel > 255)
  )
    return null;

  return `rgb(${channels[0]}, ${channels[1]}, ${channels[2]})`;
}

export function animateGifFrames(frames, canvas, texture, options = {}) {
  if (!Array.isArray(frames) || !frames.length) {
    throw new Error("GIF không có khung hình");
  }

  const width = canvas.width;
  const height = canvas.height;
  const context = canvas.getContext("2d");
  const createCanvas = options.createCanvas || (() => document.createElement("canvas"));
  const ImageDataConstructor = options.ImageDataConstructor || ImageData;
  const requestFrame = options.requestAnimationFrame || requestAnimationFrame;
  const patchCanvas = createCanvas();
  let restoreCanvas = null;
  let previousFrame = null;
  let hasRestoreFrame = false;
  let frameIndex = 0;
  let lastTime = 0;

  texture.userData ||= {};

  function loop(now) {
    if (texture.userData.disposed) return;
    const frame = frames[frameIndex];
    const delayMs = (frame.delay || 10) * 10;

    if (now - lastTime >= delayMs) {
      lastTime = now;

      if (frameIndex === 0 && previousFrame) {
        context.clearRect(0, 0, width, height);
        previousFrame = null;
        hasRestoreFrame = false;
      } else if (previousFrame?.disposalType === 2) {
        const { left, top, width: frameWidth, height: frameHeight } = previousFrame.dims;
        context.clearRect(left, top, frameWidth, frameHeight);
        if (options.backgroundColor) {
          context.fillStyle = options.backgroundColor;
          context.fillRect(left, top, frameWidth, frameHeight);
        }
      } else if (previousFrame?.disposalType === 3 && hasRestoreFrame) {
        context.clearRect(0, 0, width, height);
        context.drawImage(restoreCanvas, 0, 0);
      }

      if (frame.disposalType === 3) {
        restoreCanvas ||= createCanvas();
        restoreCanvas.width = width;
        restoreCanvas.height = height;
        restoreCanvas.getContext("2d").drawImage(canvas, 0, 0);
        hasRestoreFrame = true;
      } else {
        hasRestoreFrame = false;
      }

      patchCanvas.width = frame.dims.width;
      patchCanvas.height = frame.dims.height;
      const patchContext = patchCanvas.getContext("2d");
      const imageData = new ImageDataConstructor(
        new Uint8ClampedArray(frame.patch),
        frame.dims.width,
        frame.dims.height
      );
      patchContext.putImageData(imageData, 0, 0);
      context.drawImage(patchCanvas, frame.dims.left, frame.dims.top);

      texture.needsUpdate = true;
      previousFrame = frame;
      frameIndex = (frameIndex + 1) % frames.length;
    }

    requestFrame(loop);
  }

  requestFrame(loop);
}