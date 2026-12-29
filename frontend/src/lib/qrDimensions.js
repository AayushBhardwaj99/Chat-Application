// Read only container metadata before handing compressed bytes to a decoder.
// A missing/truncated header throws or returns false. Keep the bitmap check too.
export function safeQRDimensions(buffer, type) {
  const view = new DataView(buffer);
  const u8 = i => view.getUint8(i);
  const be = i => view.getUint32(i);
  const le = i => view.getUint32(i, true);
  const fits = (w, h) => w > 0 && h > 0 && w * h <= 24000000;
  if (type === "image/png") {
    return be(0) === 0x89504e47 && be(4) === 0x0d0a1a0a && be(8) === 13 &&
      be(12) === 0x49484452 && fits(be(16), be(20));
  }
  if (type === "image/jpeg" && view.getUint16(0) === 0xffd8) {
    let i = 2;
    while (i < buffer.byteLength && u8(i++) === 255) {
      while (u8(i) === 255) i++;
      const marker = u8(i++);
      const size = view.getUint16(i);
      if (size < 2 || i + size > buffer.byteLength) return false;
      if ([0xc0, 0xc1, 0xc2].includes(marker)) {
        return size >= 8 && fits(view.getUint16(i + 5), view.getUint16(i + 3));
      }
      if (marker === 0xda || marker === 0xd9) return false;
      i += size;
    }
  }
  if (type === "image/webp" && be(0) === 0x52494646 && be(8) === 0x57454250) {
    switch (be(12)) {
      case 0x56503858: // VP8X canvas, exclude animation
        return !(u8(20) & 2) && fits(1 + (le(24) & 0xffffff), 1 + (le(26) >>> 8));
      case 0x5650384c: // VP8L
        return u8(20) === 47 && fits(1 + (le(21) & 16383), 1 + ((le(21) >>> 14) & 16383));
      case 0x56503820: // VP8
        return fits(view.getUint16(26, true) & 16383, view.getUint16(28, true) & 16383);
    }
  }
  return false;
}
