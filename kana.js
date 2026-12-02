'use strict';
// かな ⇄ 音で送るつづり(2026-12-02)。
// ggwave は1バイトずつ音にするので、かなを UTF-8 のまま送ると1文字が3バイトになり、音が約3倍の長さになる。
// そこで、送る側(director.js)はかなをローマ字に直して送り、受ける側(reader/index.html)が同じ表でかなに戻す。
// 手書きのローマ字は元に戻せない所があった(「わっ！」が wa!、「カーソル」が kaasoru)ので、つづりはこの表だけで決める。
//   小文字 = ひらがな、大文字 = カタカナ。空白は送らない
//   ん = n(次が母音か y のときは n' と書いて、な行と区別する)
//   っ = 次の子音を重ねる(tta)。次に子音が無いときは q(「わっ！」= waq!)
//   ー = -   … = _   、。！？ = , . ! ?
// 送るときは、前に話す子の印、後ろに確かめの1バイトを付ける(下の pack)。
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.Kana = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const ROWS = {
    '': 'あいうえお', k: 'かきくけこ', s: 'さ_すせそ', t: 'た__てと', n: 'なにぬねの', h: 'はひ_へほ', m: 'まみむめも', r: 'らりるれろ',
    g: 'がぎぐげご', z: 'ざ_ずぜぞ', d: 'だ__でど', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ', x: 'ぁぃぅぇぉ',
  };
  const PAIRS = [
    ['shi', 'し'], ['chi', 'ち'], ['tsu', 'つ'], ['fu', 'ふ'], ['ji', 'じ'], ['dji', 'ぢ'], ['dzu', 'づ'],
    ['ya', 'や'], ['yu', 'ゆ'], ['yo', 'よ'], ['wa', 'わ'], ['wo', 'を'], ['vu', 'ゔ'],
    ['xya', 'ゃ'], ['xyu', 'ゅ'], ['xyo', 'ょ'], ['xwa', 'ゎ'],
    ['wi', 'うぃ'], ['we', 'うぇ'], ['ti', 'てぃ'], ['di', 'でぃ'], ['she', 'しぇ'], ['che', 'ちぇ'], ['je', 'じぇ'],
    ['fa', 'ふぁ'], ['fi', 'ふぃ'], ['fe', 'ふぇ'], ['fo', 'ふぉ'],
    ['-', 'ー'], [',', '、'], ['.', '。'], ['!', '！'], ['?', '？'], ['_', '…'], ['/', '・'], ['~', '〜'], [' ', ' '],
  ];
  for (const c in ROWS) [...ROWS[c]].forEach((k, i) => { if (k !== '_') PAIRS.push([c + 'aiueo'[i], k]); });
  // 拗音(きゃ・しゅ・ちょ など)
  for (const [c, k] of [['ky', 'き'], ['sh', 'し'], ['ch', 'ち'], ['ny', 'に'], ['hy', 'ひ'], ['my', 'み'], ['ry', 'り'], ['gy', 'ぎ'], ['j', 'じ'], ['by', 'び'], ['py', 'ぴ']])
    [...'ゃゅょ'].forEach((y, i) => PAIRS.push([c + 'auo'[i], k + y]));

  const toKana = new Map(PAIRS), toRoma = new Map(PAIRS.map(([r, k]) => [k, r]));
  const VOWEL = /^[aiueo]/, DOUBLE = /^[kstcpgzjdbhfmrwv]/, HIRA = /[ぁ-ゖ]/g, KATA = /[ァ-ヶ]/g; // replace にしか使わない(g 付きの正規表現を test に使うと位置がずれる)
  const hira = s => s.replace(KATA, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  const kata = s => s.replace(HIRA, c => String.fromCharCode(c.charCodeAt(0) + 0x60));

  // かなの1かたまりを取り出す。[ローマ字, 進んだ文字数, カタカナか]
  function unit(s, i) {
    const two = hira(s.slice(i, i + 2)), one = hira(s[i]);
    // 2文字のかたまり(きゃ・ふぁ など)は、2文字とも同じ字の種類のときだけまとめる(「しュ」は し と ュ に分けて送る)
    if (two.length === 2 && toRoma.has(two) && (one !== s[i]) === (hira(s[i + 1]) !== s[i + 1])) return [toRoma.get(two), 2, one !== s[i]];
    return toRoma.has(one) ? [toRoma.get(one), 1, one !== s[i]] : null;
  }

  // かな → 送るつづり。かな以外(漢字など)が入っていたら例外を投げる
  function encode(text) {
    const s = text.normalize('NFC').replace(/[　]/g, ' ').replace(/～/g, '〜');
    let out = '', i = 0, pend = null; // pend は、次のかたまりを見てから書く「ん」「っ」
    const flush = next => {
      if (!pend) return;
      const up = pend.up, r = pend.k === 'n' ? (next && /^[aiueoy]/.test(next) ? "n'" : 'n') : (next && DOUBLE.test(next) ? next[0] : 'q');
      out += up ? r.toUpperCase() : r; pend = null;
    };
    while (i < s.length) {
      const h = hira(s[i]), up = h !== s[i];
      if (h === 'ん' || h === 'っ') { flush(h === 'ん' ? 'n' : null); pend = { k: h === 'ん' ? 'n' : 'q', up }; i++; continue; }
      const u = unit(s, i);
      if (!u) throw new Error('かなに直せない文字「' + s[i] + '」: ' + text);
      flush(u[0]);
      out += u[2] ? u[0].toUpperCase() : u[0];
      i += u[1];
    }
    flush(null);
    return out;
  }

  // 送るつづり → かな。表に無い文字は、そのまま出す(聞きまちがえた音でも、止まらずに何かを表示するため)
  function decode(wire) {
    let out = '', i = 0;
    while (i < wire.length) {
      const c = wire[i], low = c.toLowerCase(), up = c !== low, put = k => { out += up ? kata(k) : k; };
      if (low === 'q') { put('っ'); i++; continue; }
      if (low === 'n' && !VOWEL.test(wire.slice(i + 1).toLowerCase()) && (wire[i + 1] || '').toLowerCase() !== 'y') { put('ん'); i += wire[i + 1] === "'" ? 2 : 1; continue; }
      if (DOUBLE.test(low) && (wire[i + 1] || '').toLowerCase() === low) { put('っ'); i++; continue; }
      let hit = 0;
      for (let n = 3; n >= 1; n--) { const k = toKana.get(wire.slice(i, i + n).toLowerCase()); if (k !== undefined) { put(k); hit = n; break; } }
      if (!hit) { out += c; hit = 1; }
      i += hit;
    }
    return out;
  }

  // 1回に送る文字の並びは「話す子(1バイト)+ セリフのローマ字 + 確かめの1バイト」。
  // 話す子は、0x40 に子ごとのビットを足した文字(ヒョコだけなら A、ヌピとヌパなら X)。
  // 確かめの1バイトは、それより前の全部の文字から計算した数。ggwave は、音がきれいでも100回に1回ほど化けた文字を返すので、
  // 受ける側はこの数が合わない物を捨てる(化けた文字を画面に出さない)。
  const CAST = ['hyoko', 'pitto', 'chigi', 'nupi', 'nupa'];
  const check = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 4093; return String.fromCharCode(0x30 + h % 64); };
  function pack(who, text) {
    const mask = [].concat(who).reduce((m, n) => m | (1 << CAST.indexOf(n)), 0);
    if (!(mask >= 1 && mask <= 31)) throw new Error('知らない名前: ' + who);
    const body = String.fromCharCode(0x40 + mask) + encode(text);
    return body + check(body);
  }
  // 聞き取った文字の並びを { who, text } に戻す。化けていたら null
  function unpack(wire) {
    const m = wire.charCodeAt(0) - 0x40, body = wire.slice(0, -1);
    if (wire.length < 2 || !(m >= 1 && m <= 31) || check(body) !== wire.slice(-1)) return null;
    return { who: CAST.filter((n, i) => m & (1 << i)), text: decode(body.slice(1)) };
  }

  return { encode, decode, pack, unpack, CAST };
});
