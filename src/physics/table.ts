// Masa geometrisi ve fiziksel parametreler. Birimler SI (metre, kg, saniye).
// Koordinatlar: x masanın uzun ekseni, z kısa ekseni, y yukarı. y = 0 çuha yüzeyi.

export interface Seg {
  ax: number; az: number; bx: number; bz: number;
  len: number; piece: number; jaw: boolean;
}
export interface Pocket {
  id: number; x: number; z: number; r: number; wallR: number;
  ox: number; oz: number;          // masadan dışarı bakan birim vektör
  mx: number; mz: number;          // ağzın orta noktası
  mouth: number; corner: boolean; name: string;
}
export interface Piece {
  pts: [number, number][];         // burun çizgisi, arkadan arkaya
  nx: number; nz: number;          // masaya bakan normal
  back: number;                    // arka hattın normal yönündeki uzaklığı
}
export interface Physics {
  g: number; muS: number; muR: number; spinDecel: number;
  eBall: number; eCushion: number; eCushionSlope: number; muCushion: number;
  eBed: number; cueMass: number; tipE: number; maxCue: number;
}
export type TableKind = 'carom' | 'carom4' | 'pool' | 'snooker';
export interface TableSpec {
  kind: TableKind; L: number; W: number; R: number; m: number;
  cushionH: number; cushionW: number; railW: number; railTop: number;
  phys: Physics; pieces: Piece[]; segs: Seg[]; pockets: Pocket[];
  bedHeight: number;               // yerden çuhaya yükseklik
}

interface Jaw { mouth: number; turn: number; round: number }

const DEG = Math.PI / 180;

/** Bir bant ucundaki ağız profili: [uca uzaklık, derinlik] listesi. */
function jawProfile(j: Jaw, corner: boolean, depth: number): [number, number][] {
  const a = corner ? j.mouth / Math.SQRT2 : j.mouth / 2;
  const phi = j.turn * DEG;
  const t = j.round * Math.tan(phi / 2);
  const out: [number, number][] = [];
  const n = Math.max(4, Math.round(j.turn / 4.5));
  const s0 = a + t;
  for (let i = 0; i <= n; i++) {
    const th = (phi * i) / n;
    const s = s0 - j.round * Math.sin(th);
    const d = j.round * (1 - Math.cos(th));
    if (d >= depth) {
      const [ps, pd] = out[out.length - 1];
      const k = (depth - pd) / (d - pd);
      out.push([ps + (s - ps) * k, depth]);
      return out;
    }
    out.push([s, d]);
  }
  const [ls, ld] = out[out.length - 1];
  out.push([ls - (depth - ld) / Math.tan(phi), depth]);
  return out;
}

function build(
  base: Omit<TableSpec, 'pieces' | 'segs' | 'pockets'>,
  pk?: { corner: Jaw; side: Jaw; cr: number; cd: number; sr: number; sd: number },
): TableSpec {
  const { L, W, cushionW } = base;
  const hx = L / 2, hz = W / 2;
  const pieces: Piece[] = [];
  const pockets: Pocket[] = [];

  // Yerel (t, d) düzleminden dünya koordinatına parça ekler.
  const add = (
    from: number, to: number,
    map: (t: number, d: number) => [number, number],
    nx: number, nz: number, back: number,
    ja?: [number, number][], jb?: [number, number][],
  ) => {
    const pts: [number, number][] = [];
    if (ja) for (let i = ja.length - 1; i >= 0; i--) pts.push(map(from + ja[i][0], ja[i][1]));
    else pts.push(map(from, 0));
    if (jb) for (const [s, d] of jb) pts.push(map(to - s, d));
    else pts.push(map(to, 0));
    pieces.push({ pts, nx, nz, back });
  };

  if (!pk) {
    add(-hx, hx, (t, d) => [t, hz + d], 0, -1, hz + cushionW);
    add(-hx, hx, (t, d) => [t, -hz - d], 0, 1, hz + cushionW);
    add(-hz, hz, (t, d) => [hx + d, t], -1, 0, hx + cushionW);
    add(-hz, hz, (t, d) => [-hx - d, t], 1, 0, hx + cushionW);
  } else {
    const c = jawProfile(pk.corner, true, cushionW);
    const s = jawProfile(pk.side, false, cushionW);
    for (const sg of [1, -1]) {
      add(-hx, 0, (t, d) => [t, sg * (hz + d)], 0, -sg, hz + cushionW, c, s);
      add(0, hx, (t, d) => [t, sg * (hz + d)], 0, -sg, hz + cushionW, s, c);
      add(-hz, hz, (t, d) => [sg * (hx + d), t], -sg, 0, hx + cushionW, c, c);
    }
    const k = Math.SQRT1_2;
    const names = ['sol alt', 'sol üst', 'sağ alt', 'sağ üst'];
    let id = 0;
    for (const sx of [-1, 1]) for (const sz of [1, -1]) {
      const off = pk.cd * k, a = pk.corner.mouth / Math.SQRT2;
      pockets.push({
        id, x: sx * (hx + off), z: sz * (hz + off), r: pk.cr, wallR: pk.cr + 0.001,
        ox: sx * k, oz: sz * k, mx: sx * (hx - a / 2), mz: sz * (hz - a / 2),
        mouth: pk.corner.mouth, corner: true, name: names[id] + ' köşe',
      });
      id++;
    }
    for (const sz of [1, -1]) {
      pockets.push({
        id, x: 0, z: sz * (hz + pk.sd), r: pk.sr, wallR: pk.sr + 0.001,
        ox: 0, oz: sz, mx: 0, mz: sz * hz, mouth: pk.side.mouth, corner: false,
        name: sz > 0 ? 'alt orta' : 'üst orta',
      });
      id++;
    }
  }

  const segs: Seg[] = [];
  pieces.forEach((p, pi) => {
    for (let i = 0; i + 1 < p.pts.length; i++) {
      const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-6) continue;
      const nd = p.nx !== 0 ? Math.abs(ax - bx) : Math.abs(az - bz);
      segs.push({ ax, az, bx, bz, len, piece: pi, jaw: nd > 1e-6 });
    }
  });
  return { ...base, pieces, segs, pockets };
}

const G = 9.81;

export function makeTable(kind: TableKind): TableSpec {
  switch (kind) {
    case 'carom':
      return build({
        kind, L: 2.84, W: 1.42, R: 0.03075, m: 0.21, cushionH: 0.037,
        cushionW: 0.05, railW: 0.125, railTop: 0.0415, bedHeight: 0.77,
        phys: {
          g: G, muS: 0.17, muR: 0.0062, spinDecel: 7.5, eBall: 0.955,
          eCushion: 0.98, eCushionSlope: 0.01, muCushion: 0.17, eBed: 0.46,
          cueMass: 0.52, tipE: 0.75, maxCue: 6.2,
        },
      });
    case 'carom4':
      return build({
        kind, L: 2.54, W: 1.27, R: 0.03275, m: 0.242, cushionH: 0.039,
        cushionW: 0.05, railW: 0.125, railTop: 0.0435, bedHeight: 0.77,
        phys: {
          g: G, muS: 0.17, muR: 0.0064, spinDecel: 7.5, eBall: 0.955,
          eCushion: 0.98, eCushionSlope: 0.01, muCushion: 0.17, eBed: 0.46,
          cueMass: 0.52, tipE: 0.75, maxCue: 6.0,
        },
      });
    case 'pool':
      return build({
        kind, L: 2.54, W: 1.27, R: 0.028575, m: 0.17, cushionH: 0.0363,
        cushionW: 0.05, railW: 0.118, railTop: 0.0405, bedHeight: 0.79,
        phys: {
          g: G, muS: 0.2, muR: 0.0095, spinDecel: 10, eBall: 0.95,
          eCushion: 0.95, eCushionSlope: 0.018, muCushion: 0.18, eBed: 0.46,
          cueMass: 0.54, tipE: 0.75, maxCue: 8.6,
        },
      }, {
        corner: { mouth: 0.1165, turn: 38.5, round: 0.005 },
        side: { mouth: 0.130, turn: 76, round: 0.005 },
        cr: 0.062, cd: 0.0417, sr: 0.0635, sd: 0.0675,
      });
    case 'snooker':
      return build({
        kind, L: 3.569, W: 1.778, R: 0.02625, m: 0.142, cushionH: 0.0362,
        cushionW: 0.05, railW: 0.118, railTop: 0.0405, bedHeight: 0.85,
        phys: {
          g: G, muS: 0.2, muR: 0.0088, spinDecel: 9.5, eBall: 0.955,
          eCushion: 0.98, eCushionSlope: 0.016, muCushion: 0.14, eBed: 0.45,
          cueMass: 0.5, tipE: 0.75, maxCue: 6.8,
        },
      }, {
        corner: { mouth: 0.0865, turn: 43.5, round: 0.085 },
        side: { mouth: 0.0985, turn: 80, round: 0.044 },
        cr: 0.0475, cd: 0.0425, sr: 0.0475, sd: 0.0505,
      });
  }
}
