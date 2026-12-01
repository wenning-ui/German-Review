// 使用 Canvas 建立 OCR 專用影像副本，原始上傳檔保持不變。
export async function preprocessImage(file, options = {}) {
  const contrast = Number(options.contrast ?? 1.4);
  const threshold = Number(options.threshold ?? 180);
  const scale = Number(options.scale ?? 2);
  const rotation = Number(options.rotation ?? 0);
  const image = await createImageBitmap(file);

  try {
    const radians = rotation * Math.PI / 180;
    const width = image.width;
    const height = image.height;
    const rotatedWidth = Math.ceil(Math.abs(width * Math.cos(radians)) + Math.abs(height * Math.sin(radians)));
    const rotatedHeight = Math.ceil(Math.abs(height * Math.cos(radians)) + Math.abs(width * Math.sin(radians)));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(rotatedWidth * scale));
    canvas.height = Math.max(1, Math.round(rotatedHeight * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('瀏覽器無法建立 Canvas 影像處理環境。');

    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate(radians);
    context.scale(scale, scale);
    context.drawImage(image, -width / 2, -height / 2);

    // 灰階、拉高對比後依門檻轉成黑白，減少紙張底色的干擾。
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    const values = pixels.data;
    for (let index = 0; index < values.length; index += 4) {
      const gray = 0.299 * values[index] + 0.587 * values[index + 1] + 0.114 * values[index + 2];
      const adjusted = Math.max(0, Math.min(255, (gray - 128) * contrast + 128));
      const binary = adjusted < threshold ? 0 : 255;
      values[index] = binary;
      values[index + 1] = binary;
      values[index + 2] = binary;
      values[index + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return canvas;
  } finally {
    image.close();
  }
}
