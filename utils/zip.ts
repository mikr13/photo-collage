/** ZIP STORE: images are already compressed, so another compression worker
 * adds memory and CPU without meaningfully reducing the download. */
export function createZip(files: { name: string; data: Uint8Array }[]): Blob {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  const entries = files.map(file => {
    let crc = 0xffffffff;
    for (const byte of file.data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
    return { ...file, name: new TextEncoder().encode(file.name), crc: (crc ^ 0xffffffff) >>> 0, offset: 0 };
  });
  const localSize = entries.reduce((n, f) => n + 30 + f.name.length + f.data.length, 0);
  const centralSize = entries.reduce((n, f) => n + 46 + f.name.length, 0);
  const output = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(output.buffer);
  const u16 = (offset: number, value: number) => view.setUint16(offset, value, true);
  const u32 = (offset: number, value: number) => view.setUint32(offset, value, true);
  let p = 0;
  for (const file of entries) {
    file.offset = p;
    u32(p, 0x04034b50); u16(p + 4, 20); u16(p + 6, 0x800); u16(p + 12, 33);
    u32(p + 14, file.crc); u32(p + 18, file.data.length); u32(p + 22, file.data.length); u16(p + 26, file.name.length);
    output.set(file.name, p + 30); output.set(file.data, p + 30 + file.name.length);
    p += 30 + file.name.length + file.data.length;
  }
  for (const file of entries) {
    u32(p, 0x02014b50); u16(p + 4, 20); u16(p + 6, 20); u16(p + 8, 0x800); u16(p + 14, 33);
    u32(p + 16, file.crc); u32(p + 20, file.data.length); u32(p + 24, file.data.length);
    u16(p + 28, file.name.length); u32(p + 42, file.offset); output.set(file.name, p + 46);
    p += 46 + file.name.length;
  }
  u32(p, 0x06054b50); u16(p + 8, entries.length); u16(p + 10, entries.length); u32(p + 12, centralSize); u32(p + 16, localSize);
  return new Blob([output], { type: 'application/zip' });
}
