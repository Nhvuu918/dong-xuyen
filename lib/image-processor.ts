import sharp from 'sharp';

const limitInputPixels = 32_000_000;
const maxEdge = 8192;
const formats = { 'image/png':'png', 'image/jpeg':'jpeg', 'image/webp':'webp' } as const;

// Decode every pixel and encode a new static image. No EXIF, GPS or trailing input bytes.
export async function processImage(input: Uint8Array, mime: keyof typeof formats, maxBytes: number) {
  if (!input.length || input.length > maxBytes) return null;
  try {
    const image = sharp(input, { limitInputPixels, failOn: 'warning' });
    const info = await image.metadata();
    if (info.format !== formats[mime] || (info.pages ?? 1) !== 1 ||
        !info.width || !info.height || Math.max(info.width, info.height) > maxEdge) return null;
    const pipeline = image.rotate().toColourspace('srgb').timeout({ seconds: 12 });
    if (mime === 'image/png') pipeline.png();
    else if (mime === 'image/webp') pipeline.webp({quality: 92});
    else pipeline.jpeg({quality: 92, chromaSubsampling: '4:4:4'});
    const output = await pipeline.toBuffer();
    return output.byteLength <= maxBytes ? new Uint8Array(output) : null;
  } catch {
    return null;
  }
}
