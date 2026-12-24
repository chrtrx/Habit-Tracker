// ChaCha20-Poly1305 (RFC 8439) in reinem JavaScript. Planer und Widget nutzen dieselbe Datei,
// weil Scriptable keine eingebaute Verschlüsselung hat. Alles in Hex.
var geheim = (() => {
  const toHex = b => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  const toBytes = h => Uint8Array.from(h.match(/../g) || [], x => parseInt(x, 16));
  const utf = s => Uint8Array.from(unescape(encodeURIComponent(s)), c => c.charCodeAt(0));
  const text = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return decodeURIComponent(escape(s)); };
  const word = (b, i) => (b[i] | b[i + 1] << 8 | b[i + 2] << 16 | b[i + 3] << 24) >>> 0;
  function block(key, n, nonce) {
    const s = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574];
    for (let i = 0; i < 32; i += 4) s.push(word(key, i));
    s.push(n, word(nonce, 0), word(nonce, 4), word(nonce, 8));
    const x = s.slice(), rot = (v, c) => (v << c | v >>> (32 - c)) >>> 0;
    const q = (a, b, c, d) => {
      x[a] = (x[a] + x[b]) >>> 0; x[d] = rot(x[d] ^ x[a], 16); x[c] = (x[c] + x[d]) >>> 0; x[b] = rot(x[b] ^ x[c], 12);
      x[a] = (x[a] + x[b]) >>> 0; x[d] = rot(x[d] ^ x[a], 8); x[c] = (x[c] + x[d]) >>> 0; x[b] = rot(x[b] ^ x[c], 7);
    };
    for (let i = 0; i < 10; i++) { q(0, 4, 8, 12); q(1, 5, 9, 13); q(2, 6, 10, 14); q(3, 7, 11, 15); q(0, 5, 10, 15); q(1, 6, 11, 12); q(2, 7, 8, 13); q(3, 4, 9, 14); }
    const out = new Uint8Array(64);
    x.forEach((v, i) => { const w = (v + s[i]) >>> 0; for (let j = 0; j < 4; j++) out[i * 4 + j] = w >>> 8 * j; });
    return out;
  }
  function stream(key, nonce, data) {
    const out = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i += 64) { const k = block(key, 1 + i / 64, nonce); for (let j = i; j < Math.min(i + 64, data.length); j++) out[j] = data[j] ^ k[j - i]; }
    return out;
  }
  function tag(key, nonce, data) {
    const k = block(key, 0, nonce), num = b => BigInt('0x' + (toHex(Array.from(b).reverse()) || '0'));
    const r = num(k.slice(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn, p = (1n << 130n) - 5n;
    const pad = new Uint8Array(Math.ceil(data.length / 16) * 16 + 16);
    pad.set(data);
    for (let i = 0; i < 4; i++) pad[pad.length - 8 + i] = data.length >>> 8 * i;
    let a = 0n;
    for (let i = 0; i < pad.length; i += 16) a = (a + num(pad.slice(i, i + 16)) + (1n << 128n)) * r % p;
    a = (a + num(k.slice(16, 32))) & ((1n << 128n) - 1n);
    return toBytes(a.toString(16).padStart(32, '0')).reverse();
  }
  return {
    toHex,
    seal(keyHex, nonce, s) { const key = toBytes(keyHex), c = stream(key, nonce, utf(s)); return toHex(nonce) + toHex(c) + toHex(tag(key, nonce, c)); },
    open(keyHex, hex) {
      const key = toBytes(keyHex), all = toBytes(hex), nonce = all.slice(0, 12), c = all.slice(12, -16);
      if (toHex(tag(key, nonce, c)) !== toHex(all.slice(-16))) throw new Error('Passt nicht zum Schlüssel');
      return text(stream(key, nonce, c));
    }
  };
})();
