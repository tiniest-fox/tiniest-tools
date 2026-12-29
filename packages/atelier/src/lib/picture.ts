// # What a picture file is
//
// The kind and size of an image, read from its own bytes. A reference's picture may come from
// anywhere, so its name is not believed, and nothing here has to open a browser to measure it.

/** A picture's kind, as its file's extension, and its size as it is shown. */
export type Picture = { type: 'png' | 'jpg' | 'webp' | 'gif'; width: number; height: number }

/**
 * What these bytes are a picture of, or null for anything a reference cannot keep.
 *
 * An SVG is refused with the rest: it can carry a script, and the gallery would serve it.
 */
export function pictureOf(bytes: Buffer): Picture | null {
  try {
    const found = pngSize(bytes) ?? gifSize(bytes) ?? webpSize(bytes) ?? jpgSize(bytes)
    return found !== null && found.width > 0 && found.height > 0 ? found : null
  } catch (err) {
    // A file cut short is read past its end.
    if (err instanceof RangeError) return null
    throw err
  }
}

/** Whether `text` sits at `at`. */
const says = (bytes: Buffer, at: number, text: string): boolean =>
  bytes.toString('latin1', at, at + text.length) === text

/** A PNG's size is in its first chunk. */
function pngSize(bytes: Buffer): Picture | null {
  if (!says(bytes, 1, 'PNG\r\n') || !says(bytes, 12, 'IHDR')) return null
  return { type: 'png', width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

/** A GIF's size is in its header, whatever its frames are. */
function gifSize(bytes: Buffer): Picture | null {
  if (!says(bytes, 0, 'GIF8')) return null
  return { type: 'gif', width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }
}

/** A WebP of this size. */
const sized = (width: number, height: number): Picture => ({ type: 'webp', width, height })

/** WebP's three layouts each keep the size in their own place. */
function webpSize(bytes: Buffer): Picture | null {
  if (!says(bytes, 0, 'RIFF') || !says(bytes, 8, 'WEBP')) return null
  if (says(bytes, 12, 'VP8X'))
    return sized(bytes.readUIntLE(24, 3) + 1, bytes.readUIntLE(27, 3) + 1)
  if (says(bytes, 12, 'VP8L')) {
    const packed = bytes.readUInt32LE(21)
    return sized((packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1)
  }
  if (!says(bytes, 12, 'VP8 ')) return null
  return sized(bytes.readUInt16LE(26) & 0x3fff, bytes.readUInt16LE(28) & 0x3fff)
}

/** Walks a JPEG's segments to the one that holds its size, turning it as its camera said to. */
function jpgSize(bytes: Buffer): Picture | null {
  if (bytes.readUInt16BE(0) !== 0xffd8) return null
  let turned = false
  let at = 2
  while (at < bytes.length) {
    const marker = bytes.readUInt16BE(at)
    // Any number of fill bytes may come before a marker.
    if (marker === 0xffff) {
      at += 1
      continue
    }
    if (marker === 0xffe1 && says(bytes, at + 4, 'Exif')) turned = isTurned(bytes, at + 10)
    // The frame headers. The three left out share their range and are tables.
    if (marker >= 0xffc0 && marker <= 0xffcf && ![0xffc4, 0xffc8, 0xffcc].includes(marker)) {
      const [height, width] = [bytes.readUInt16BE(at + 5), bytes.readUInt16BE(at + 7)]
      return turned ? { type: 'jpg', width: height, height: width } : { type: 'jpg', width, height }
    }
    if (marker < 0xff00) return null
    at += 2 + bytes.readUInt16BE(at + 2)
  }
  return null
}

/** Whether Exif, starting at `tiff`, says the picture is shown on its side: a phone's portrait. */
function isTurned(bytes: Buffer, tiff: number): boolean {
  const little = says(bytes, tiff, 'II')
  const short = (at: number): number => (little ? bytes.readUInt16LE(at) : bytes.readUInt16BE(at))
  const long = (at: number): number => (little ? bytes.readUInt32LE(at) : bytes.readUInt32BE(at))
  const entries = tiff + long(tiff + 4)
  for (let i = 0; i < short(entries); i++) {
    const entry = entries + 2 + i * 12
    if (short(entry) === 0x0112) return short(entry + 8) >= 5
  }
  return false
}
