import * as THREE from 'three';

export interface ProceduralTextureSet {
  wallStone: THREE.CanvasTexture;
  housePlaster: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  treeBark: THREE.CanvasTexture;
  groundCobble: THREE.CanvasTexture;
  groundForest: THREE.CanvasTexture;
  groundPlain: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function configureTex(canvas: HTMLCanvasElement, repeatX: number, repeatY: number, maxAniso: number) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAniso: number): ProceduralTextureSet {
  // 1. Masonry Wall Stone
  const [wallC, wCtx] = makeCanvas(256);
  wCtx.fillStyle = '#8b8375';
  wCtx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const rowH = 256 / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : 24;
    for (let x = -32; x < 288; x += 52) {
      const shade = 128 + ((r * 17 + x * 7) % 28) - 14;
      wCtx.fillStyle = `rgb(${shade + 8}, ${shade + 2}, ${shade - 10})`;
      wCtx.fillRect(x + offset + 2, r * rowH + 2, 48, rowH - 4);
      wCtx.fillStyle = 'rgba(30,26,20,0.22)';
      wCtx.fillRect(x + offset + 2, r * rowH + rowH - 4, 48, 2);
    }
  }
  // subtle vertical weathering streaks
  for (let i = 0; i < 40; i++) {
    wCtx.fillStyle = i % 2 === 0 ? 'rgba(50,48,40,0.08)' : 'rgba(220,210,190,0.06)';
    wCtx.fillRect((i * 37) % 256, (i * 19) % 180, 5, 60 + (i % 45));
  }
  const wallStone = configureTex(wallC, 6, 2, maxAniso);

  // 2. Half-timber European House Plaster
  const [hC, hCtx] = makeCanvas(256);
  hCtx.fillStyle = '#dcd2be';
  hCtx.fillRect(0, 0, 256, 256);
  // subtle plaster speckle
  for (let i = 0; i < 380; i++) {
    const a = (i * 73) % 256;
    const b = (i * 131) % 256;
    hCtx.fillStyle = i % 2 === 0 ? 'rgba(130,115,92,0.12)' : 'rgba(255,248,236,0.15)';
    hCtx.fillRect(a, b, 3, 3);
  }
  // wooden beams
  hCtx.fillStyle = '#4e3928';
  hCtx.fillRect(0, 0, 256, 12);
  hCtx.fillRect(0, 122, 256, 10);
  hCtx.fillRect(0, 244, 256, 12);
  hCtx.fillRect(0, 0, 12, 256);
  hCtx.fillRect(122, 0, 10, 256);
  hCtx.fillRect(244, 0, 12, 256);
  // windows
  const drawWin = (x: number, y: number) => {
    hCtx.fillStyle = '#2d333b';
    hCtx.fillRect(x, y, 42, 54);
    hCtx.strokeStyle = '#6c4d35';
    hCtx.lineWidth = 4;
    hCtx.strokeRect(x, y, 42, 54);
    hCtx.fillStyle = 'rgba(218, 178, 106, 0.25)';
    hCtx.fillRect(x + 4, y + 4, 15, 22);
    hCtx.fillRect(x + 23, y + 4, 15, 22);
    hCtx.fillStyle = '#3f5244';
    hCtx.fillRect(x - 8, y, 7, 54);
    hCtx.fillRect(x + 43, y, 7, 54);
  };
  drawWin(46, 38);
  drawWin(166, 38);
  drawWin(46, 162);
  drawWin(166, 162);
  const housePlaster = configureTex(hC, 1, 1, maxAniso);

  // 3. Terracotta Roof Tiles
  const [rC, rCtx] = makeCanvas(256);
  rCtx.fillStyle = '#7e4332';
  rCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const y = row * 16;
    for (let col = 0; col < 10; col++) {
      const x = col * 28 + (row % 2 === 0 ? 0 : -14);
      const tone = 115 + ((row * 13 + col * 19) % 34) - 17;
      rCtx.fillStyle = `rgb(${tone + 18}, ${Math.round(tone * 0.56)}, ${Math.round(tone * 0.41)})`;
      rCtx.fillRect(x + 1, y + 1, 26, 14);
      rCtx.fillStyle = 'rgba(25,10,6,0.28)';
      rCtx.fillRect(x + 1, y + 13, 26, 2);
    }
  }
  const roofTile = configureTex(rC, 2, 2, maxAniso);

  // 4. Giant Tree Bark
  const [bC, bCtx] = makeCanvas(256);
  bCtx.fillStyle = '#4e3c2d';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    const x = (i * 19) % 256;
    const w = 4 + (i % 7);
    const v = 52 + ((i * 23) % 32);
    bCtx.fillStyle = `rgb(${v + 18}, ${v + 6}, ${v - 6})`;
    bCtx.fillRect(x, 0, w, 256);
    bCtx.fillStyle = 'rgba(20,14,10,0.35)';
    bCtx.fillRect(x + w - 1, (i * 31) % 120, 2, 95);
  }
  const treeBark = configureTex(bC, 2, 6, maxAniso);

  // 5. Shiganshina Cobblestone Ground
  const [gcC, gcCtx] = makeCanvas(256);
  gcCtx.fillStyle = '#6c665a';
  gcCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 12; c++) {
      const x = c * 22 + (r % 2) * 11 - 8;
      const y = r * 22;
      const l = 104 + ((r * 29 + c * 17) % 32) - 16;
      gcCtx.fillStyle = `rgb(${l + 4}, ${l}, ${l - 10})`;
      gcCtx.fillRect(x + 2, y + 2, 18, 18);
    }
  }
  const groundCobble = configureTex(gcC, 36, 36, maxAniso);

  // 6. Forest Moss Floor
  const [gfC, gfCtx] = makeCanvas(256);
  gfCtx.fillStyle = '#3f4f32';
  gfCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const x = (i * 53) % 256;
    const y = (i * 97) % 256;
    const r = 4 + (i % 9);
    gfCtx.fillStyle = i % 3 === 0 ? '#50643d' : i % 3 === 1 ? '#364429' : '#584b34';
    gfCtx.fillRect(x, y, r, r);
  }
  const groundForest = configureTex(gfC, 32, 32, maxAniso);

  // 7. Frontier Plain Grass/Dirt
  const [gpC, gpCtx] = makeCanvas(256);
  gpCtx.fillStyle = '#6d734b';
  gpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) {
    const x = (i * 61) % 256;
    const y = (i * 89) % 256;
    gpCtx.fillStyle = i % 4 === 0 ? '#857d5a' : i % 4 === 1 ? '#5f673f' : '#7b8053';
    gpCtx.fillRect(x, y, 5 + (i % 10), 4 + (i % 7));
  }
  const groundPlain = configureTex(gpC, 32, 32, maxAniso);

  // 8. Soft Radial Contact Shadow
  const [csC, csCtx] = makeCanvas(128);
  const grad = csCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, 'rgba(10, 10, 12, 0.58)');
  grad.addColorStop(0.55, 'rgba(10, 10, 12, 0.28)');
  grad.addColorStop(1, 'rgba(10, 10, 12, 0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csC);
  contactShadow.needsUpdate = true;

  return {
    wallStone,
    housePlaster,
    roofTile,
    treeBark,
    groundCobble,
    groundForest,
    groundPlain,
    contactShadow,
    dispose() {
      wallStone.dispose();
      housePlaster.dispose();
      roofTile.dispose();
      treeBark.dispose();
      groundCobble.dispose();
      groundForest.dispose();
      groundPlain.dispose();
      contactShadow.dispose();
    },
  };
}
