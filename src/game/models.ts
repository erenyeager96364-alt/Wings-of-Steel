import * as THREE from 'three';
import { getBladeOption, getCloakColor, getScarfColor } from './config';
import type { BladeId, CloakId, ScarfId } from './types';

export interface ScoutRig {
  root: THREE.Group;
  body: THREE.Group;
  cape: THREE.Group;
  capeLeft: THREE.Mesh;
  capeRight: THREE.Mesh;
  scarfTail: THREE.Group;
  scarfTip: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  bladeSlashArc: THREE.Mesh;
  cloakMat: THREE.MeshStandardMaterial;
  cloakTrimMat: THREE.MeshStandardMaterial;
  scarfMat: THREE.MeshStandardMaterial;
  bladeMat: THREE.MeshStandardMaterial;
  hairMat: THREE.MeshStandardMaterial;
  updateAppearance: (cloak: CloakId, blade: BladeId, scarf: ScarfId, hairColor: string) => void;
}

let cachedEmblemTex: THREE.CanvasTexture | null = null;

function getCloakEmblemTexture(): THREE.CanvasTexture {
  if (cachedEmblemTex) return cachedEmblemTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 320;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Neutral off-white base so cloakMat.color tints the woven fabric cleanly
    ctx.fillStyle = '#ececec';
    ctx.fillRect(0, 0, c.width, c.height);

    // Subtle vertical cloth pleat folds
    for (let x = 0; x < c.width; x += 32) {
      const pleat = ctx.createLinearGradient(x, 0, x + 32, 0);
      pleat.addColorStop(0, 'rgba(0,0,0,0.08)');
      pleat.addColorStop(0.5, 'rgba(255,255,255,0.09)');
      pleat.addColorStop(1, 'rgba(0,0,0,0.08)');
      ctx.fillStyle = pleat;
      ctx.fillRect(x, 0, 32, c.height);
    }

    // Bottom woven gradient shading + gold-tan hem stripe
    const grad = ctx.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, 'rgba(255,255,255,0.14)');
    grad.addColorStop(0.7, 'rgba(0,0,0,0.06)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.fillStyle = 'rgba(217,155,38,0.68)';
    ctx.fillRect(0, c.height - 20, c.width, 6);
    ctx.fillStyle = 'rgba(243,239,230,0.45)';
    ctx.fillRect(0, c.height - 10, c.width, 3);

    // Regiment Wings emblem (crisp geometric crest)
    ctx.save();
    ctx.translate(128, 128);
    ctx.fillStyle = '#182028';
    ctx.beginPath();
    ctx.moveTo(0, -60);
    ctx.lineTo(48, -42);
    ctx.lineTo(39, 20);
    ctx.lineTo(0, 62);
    ctx.lineTo(-39, 20);
    ctx.lineTo(-48, -42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d99b26';
    ctx.lineWidth = 4.5;
    ctx.stroke();

    // Left cobalt wing with feather notches
    ctx.fillStyle = '#2563a6';
    ctx.beginPath();
    ctx.moveTo(-4, -40);
    ctx.lineTo(-36, -28);
    ctx.lineTo(-27, -14);
    ctx.lineTo(-32, -2);
    ctx.lineTo(-19, 10);
    ctx.lineTo(-10, 28);
    ctx.lineTo(-4, 38);
    ctx.closePath();
    ctx.fill();

    // Right silver wing with feather notches
    ctx.fillStyle = '#f3efe6';
    ctx.beginPath();
    ctx.moveTo(4, -40);
    ctx.lineTo(36, -28);
    ctx.lineTo(27, -14);
    ctx.lineTo(32, -2);
    ctx.lineTo(19, 10);
    ctx.lineTo(10, 28);
    ctx.lineTo(4, 38);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d99b26';
    ctx.fillRect(-3, -42, 6, 80);
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedEmblemTex = tex;
  return tex;
}

export function createScoutRig(
  cloak: CloakId,
  blade: BladeId,
  scarf: ScarfId,
  hairColor: string
): ScoutRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0;
  root.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0xa17c52, roughness: 0.78, metalness: 0.05 });
  const jacketDarkMat = new THREE.MeshStandardMaterial({ color: 0x7d5d3b, roughness: 0.82, metalness: 0.04 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xebe5d8, roughness: 0.88, metalness: 0.02 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0xeee9dc, roughness: 0.86, metalness: 0.02 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x382317, roughness: 0.58, metalness: 0.16 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xc99636, roughness: 0.34, metalness: 0.78 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xb1bcc9, roughness: 0.24, metalness: 0.9 });
  const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x2f3640, roughness: 0.38, metalness: 0.72 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe8c1a0, roughness: 0.74, metalness: 0.02 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.18, metalness: 0.25 });
  const eyeShineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const cloakMat = new THREE.MeshStandardMaterial({
    color: getCloakColor(cloak),
    map: getCloakEmblemTexture(),
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const cloakTrimMat = new THREE.MeshStandardMaterial({
    color: getCloakColor(cloak),
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: getScarfColor(scarf),
    roughness: 0.88,
    metalness: 0.02,
  });
  const bOpt = getBladeOption(blade);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: bOpt.color,
    emissive: bOpt.emissive,
    emissiveIntensity: 0.38,
    roughness: 0.16,
    metalness: 0.94,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hairColor),
    roughness: 0.7,
    metalness: 0.05,
  });

  // Detailed Legs pivoted cleanly from hip joint (y = 0.92)
  const makeLeg = (side: -1 | 1) => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.19, 0.92, 0);

    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.5, 0.285), pantsMat);
    thigh.position.y = -0.25;
    const strapUpper = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.065, 0.305), leatherMat);
    strapUpper.position.y = -0.18;
    const strapLower = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, 0.305), leatherMat);
    strapLower.position.y = -0.36;
    const strapBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.075, 0.04), brassMat);
    strapBuckle.position.set(side * 0.06, -0.18, -0.155);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.275, 0.12, 0.3), leatherMat);
    kneePad.position.set(0, -0.49, -0.025);
    const bootCuff = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.09, 0.34), leatherMat);
    bootCuff.position.set(0, -0.54, -0.01);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.33), leatherMat);
    boot.position.set(0, -0.73, -0.02);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.295, 0.06, 0.44), darkMetalMat);
    sole.position.set(0, -0.89, -0.075);
    const toe = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.15), leatherMat);
    toe.position.set(0, -0.83, -0.19);
    leg.add(thigh, strapUpper, strapLower, strapBuckle, kneePad, bootCuff, boot, sole, toe);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // Torso jacket + lapels + layered shirt + brass-buckled ODM harness
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.74, 0.42), jacketMat);
  torso.position.y = 1.3;
  const jacketHem = new THREE.Mesh(new THREE.BoxGeometry(0.71, 0.12, 0.44), jacketDarkMat);
  jacketHem.position.y = 0.99;
  const shirtFront = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.56, 0.05), shirtMat);
  shirtFront.position.set(0, 1.31, -0.2);
  const lapelL = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.06), jacketDarkMat);
  lapelL.position.set(-0.17, 1.44, -0.205);
  lapelL.rotation.z = -0.16;
  const lapelR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.38, 0.06), jacketDarkMat);
  lapelR.position.set(0.17, 1.44, -0.205);
  lapelR.rotation.z = 0.16;
  body.add(torso, jacketHem, shirtFront, lapelL, lapelR);

  // Crossed leather ODM chest straps + brass chest ring
  const chestStrapL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 0.455), leatherMat);
  chestStrapL.position.set(-0.08, 1.3, 0);
  chestStrapL.rotation.z = 0.42;
  const chestStrapR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.84, 0.455), leatherMat);
  chestStrapR.position.set(0.08, 1.3, 0);
  chestStrapR.rotation.z = -0.42;
  const chestClasp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.06), brassMat);
  chestClasp.position.set(0, 1.32, -0.23);
  body.add(chestStrapL, chestStrapR, chestClasp);

  // Waist belt + skirt flap + utility pouches + winch spools
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.18, 0.48), leatherMat);
  belt.position.y = 0.96;
  const waistFlap = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.24, 0.42), jacketDarkMat);
  waistFlap.position.set(0, 0.82, 0.04);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.07), brassMat);
  buckle.position.set(0, 0.96, -0.24);
  const pouchL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.12), leatherMat);
  pouchL.position.set(-0.24, 0.9, -0.24);
  const pouchR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.12), leatherMat);
  pouchR.position.set(0.24, 0.9, -0.24);
  body.add(belt, waistFlap, buckle, pouchL, pouchR);

  // Twin ODM hip canisters, valves, winch spools & angled blade scabbards
  const canisterGeo = new THREE.CylinderGeometry(0.105, 0.105, 0.78, 10);
  canisterGeo.rotateX(Math.PI / 2);
  const capGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.08, 10);
  capGeo.rotateX(Math.PI / 2);
  const winchGeo = new THREE.CylinderGeometry(0.09, 0.09, 0.12, 10);
  winchGeo.rotateZ(Math.PI / 2);
  const scabbardGeo = new THREE.BoxGeometry(0.16, 0.23, 0.98);
  for (const side of [-1, 1] as const) {
    const pod = new THREE.Mesh(canisterGeo, steelMat);
    pod.position.set(side * 0.49, 0.97, 0.12);
    const capFront = new THREE.Mesh(capGeo, darkMetalMat);
    capFront.position.set(side * 0.49, 0.97, -0.26);
    const capBack = new THREE.Mesh(capGeo, darkMetalMat);
    capBack.position.set(side * 0.49, 0.97, 0.5);
    const winch = new THREE.Mesh(winchGeo, brassMat);
    winch.position.set(side * 0.42, 1.07, -0.14);
    const scab = new THREE.Mesh(scabbardGeo, leatherMat);
    scab.position.set(side * 0.52, 0.82, 0.04);
    scab.rotation.set(0.14, 0, side * 0.08);
    const scabBand = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.25, 0.09), steelMat);
    scabBand.position.set(side * 0.52, 0.82, -0.22);
    scabBand.rotation.set(0.14, 0, side * 0.08);
    body.add(pod, capFront, capBack, winch, scab, scabBand);
  }

  // Rear gas exhaust thruster pack tucked cleanly beneath the hanging cloak
  const thrusterHousing = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.18), darkMetalMat);
  thrusterHousing.position.set(0, 1.0, 0.22);
  const thrusterNozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.16, 8), steelMat);
  thrusterNozzle.rotation.x = Math.PI / 2;
  thrusterNozzle.position.set(0, 0.99, 0.31);
  body.add(thrusterHousing, thrusterNozzle);

  // Head + Eyes with highlights + Brows + Nose + Layered Hair + Scarf
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.14, 8), skinMat);
  neck.position.y = 1.7;
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.44), skinMat);
  head.position.y = 1.96;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.05), skinMat);
  nose.position.set(0, 1.9, -0.235);
  body.add(neck, head, nose);

  const eyeGeo = new THREE.BoxGeometry(0.088, 0.095, 0.04);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.105, 1.95, -0.22);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.105, 1.95, -0.22);
  const shineGeo = new THREE.BoxGeometry(0.028, 0.028, 0.045);
  const shineL = new THREE.Mesh(shineGeo, eyeShineMat);
  shineL.position.set(-0.088, 1.975, -0.222);
  const shineR = new THREE.Mesh(shineGeo, eyeShineMat);
  shineR.position.set(0.122, 1.975, -0.222);
  const browGeo = new THREE.BoxGeometry(0.115, 0.032, 0.042);
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.105, 2.035, -0.225);
  leftBrow.rotation.z = -0.14;
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.105, 2.035, -0.225);
  rightBrow.rotation.z = 0.14;
  body.add(leftEye, rightEye, shineL, shineR, leftBrow, rightBrow);

  const hairCrown = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.23, 0.5), hairMat);
  hairCrown.position.set(0, 2.15, 0.02);
  const hairTopTuft = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.3), hairMat);
  hairTopTuft.position.set(-0.04, 2.27, 0.04);
  hairTopTuft.rotation.z = 0.12;
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.16), hairMat);
  hairBack.position.set(0, 1.95, 0.21);
  const hairBangL = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.1), hairMat);
  hairBangL.position.set(-0.16, 2.05, -0.22);
  hairBangL.rotation.z = 0.18;
  const hairBangR = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.2, 0.1), hairMat);
  hairBangR.position.set(0.16, 2.05, -0.22);
  hairBangR.rotation.z = -0.18;
  const hairBangMid = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.09), hairMat);
  hairBangMid.position.set(0.01, 2.1, -0.23);
  const hairSideL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.32), hairMat);
  hairSideL.position.set(-0.245, 1.97, 0.02);
  const hairSideR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.32), hairMat);
  hairSideR.position.set(0.245, 1.97, 0.02);
  body.add(hairCrown, hairTopTuft, hairBack, hairBangL, hairBangR, hairBangMid, hairSideL, hairSideR);

  // Articulated scarf collar + two-segment trailing tail (NEGATIVE rotation.x sweeps OUT behind +Z!)
  const scarfMesh = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.17, 0.54), scarfMat);
  scarfMesh.position.set(0, 1.71, 0.02);
  const scarfKnot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.12), scarfMat);
  scarfKnot.position.set(0.15, 1.69, 0.32);

  const scarfTail = new THREE.Group();
  scarfTail.position.set(0.15, 1.69, 0.36);
  const scarfSeg1 = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.06), scarfMat);
  scarfSeg1.position.set(0, -0.17, 0);
  const scarfTipGeo = new THREE.BoxGeometry(0.14, 0.32, 0.05);
  scarfTipGeo.translate(0, -0.16, 0);
  const scarfTip = new THREE.Mesh(scarfTipGeo, scarfMat);
  scarfTip.position.set(0, -0.32, 0);
  scarfTip.rotation.x = -0.18;
  scarfTail.add(scarfSeg1, scarfTip);
  scarfTail.rotation.x = -0.32;
  body.add(scarfMesh, scarfKnot, scarfTail);

  // Regiment fluttering multi-panel cloak
  // IMPORTANT: Under Three.js right-handed coords, hanging -Y panels require NEGATIVE rotation.x to drape OUTWARD behind +Z!
  const mantle = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.19, 0.56), cloakTrimMat);
  mantle.position.set(0, 1.63, 0.03);
  const mantleClasp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.06), brassMat);
  mantleClasp.position.set(0, 1.62, -0.255);
  body.add(mantle, mantleClasp);

  const cape = new THREE.Group();
  cape.position.set(0, 1.62, 0.3);
  const capeCenterGeo = new THREE.BoxGeometry(0.76, 1.02, 0.055);
  capeCenterGeo.translate(0, -0.51, 0);
  const capeCenter = new THREE.Mesh(capeCenterGeo, cloakMat);
  cape.add(capeCenter);

  const sidePanelGeo = new THREE.BoxGeometry(0.24, 0.94, 0.045);
  sidePanelGeo.translate(0, -0.47, 0);
  const capeLeft = new THREE.Mesh(sidePanelGeo, cloakTrimMat);
  capeLeft.position.set(-0.44, -0.02, -0.02);
  capeLeft.rotation.set(0, 0.22, -0.08);
  const capeRight = new THREE.Mesh(sidePanelGeo, cloakTrimMat);
  capeRight.position.set(0.44, -0.02, -0.02);
  capeRight.rotation.set(0, -0.22, 0.08);
  cape.add(capeLeft, capeRight);

  cape.rotation.x = -0.24;
  body.add(cape);

  // Arms holding dual Ultrahard Steel Blades
  const makeArm = (side: -1 | 1) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.45, 1.56, 0);
    const epaulette = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.1, 0.25), jacketDarkMat);
    epaulette.position.y = 0.02;
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.56, 0.22), jacketMat);
    sleeve.position.y = -0.26;
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.24), leatherMat);
    cuff.position.y = -0.49;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.18), skinMat);
    hand.position.set(0, -0.57, -0.02);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.3), darkMetalMat);
    handle.position.set(0, -0.58, -0.15);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.2, 0.06), steelMat);
    guard.position.set(0, -0.58, -0.3);
    const bladeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.105, 1.32), bladeMat);
    bladeMesh.position.set(0, -0.58, -0.96);
    arm.add(epaulette, sleeve, cuff, hand, handle, guard, bladeMesh);
    arm.rotation.x = -0.35;
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  // Slash arc FX mesh
  const arcGeo = new THREE.RingGeometry(1.15, 3.45, 24, 1, -Math.PI * 0.65, Math.PI * 1.3);
  const arcMat = new THREE.MeshBasicMaterial({
    color: 0xf7fbff,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const bladeSlashArc = new THREE.Mesh(arcGeo, arcMat);
  bladeSlashArc.rotation.set(Math.PI / 2 - 0.18, 0.15, 0);
  bladeSlashArc.position.set(0, 1.28, -1.15);
  bladeSlashArc.visible = false;
  body.add(bladeSlashArc);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = obj !== bladeSlashArc;
    }
  });

  return {
    root,
    body,
    cape,
    capeLeft,
    capeRight,
    scarfTail,
    scarfTip,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    bladeSlashArc,
    cloakMat,
    cloakTrimMat,
    scarfMat,
    bladeMat,
    hairMat,
    updateAppearance(nextCloak, nextBlade, nextScarf, nextHair) {
      const hex = getCloakColor(nextCloak);
      cloakMat.color.setHex(hex);
      cloakTrimMat.color.setHex(hex);
      scarfMat.color.setHex(getScarfColor(nextScarf));
      const bo = getBladeOption(nextBlade);
      bladeMat.color.setHex(bo.color);
      bladeMat.emissive.setHex(bo.emissive);
      hairMat.color.set(nextHair);
    },
  };
}

export type TitanKind = 'pure' | 'abnormal' | 'armored' | 'colossal';

export interface TitanRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  napeMesh: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  rightHandAnchor: THREE.Object3D;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  armorPlates: THREE.Mesh[];
  skinMat: THREE.MeshStandardMaterial;
  eyeMat: THREE.MeshStandardMaterial;
  napeMat: THREE.MeshStandardMaterial;
  height: number;
}

export function createTitanRig(kind: TitanKind, scaleHeight: number): TitanRig {
  const root = new THREE.Group();
  const s = scaleHeight / 10;

  const isArmored = kind === 'armored';
  const isColossal = kind === 'colossal';
  const isAbnormal = kind === 'abnormal';

  const baseSkin = isColossal
    ? 0x9b2c25
    : isArmored
      ? 0x8d3a30
      : isAbnormal
        ? 0xd6b08c
        : 0xc9a080;

  const muscleShade = isColossal ? 0x731d18 : isArmored ? 0x6f2d25 : 0xb28868;

  const skinMat = new THREE.MeshStandardMaterial({
    color: baseSkin,
    roughness: isColossal ? 0.58 : 0.8,
    metalness: 0.04,
  });

  const muscleMat = new THREE.MeshStandardMaterial({
    color: muscleShade,
    roughness: 0.72,
    metalness: 0.05,
  });

  const armorMat = new THREE.MeshStandardMaterial({
    color: 0xd9ccb2,
    roughness: 0.42,
    metalness: 0.25,
  });

  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x2b1d18,
    roughness: 0.9,
  });

  const mouthInnerMat = new THREE.MeshStandardMaterial({
    color: 0x561013,
    roughness: 0.45,
  });

  const teethMat = new THREE.MeshStandardMaterial({
    color: 0xf4eee1,
    roughness: 0.55,
  });

  const eyeMat = new THREE.MeshStandardMaterial({
    color: isAbnormal || isColossal ? 0xffa733 : 0xf4ece1,
    emissive: isAbnormal || isColossal ? 0xff5a00 : isArmored ? 0xd99b26 : 0x552a16,
    emissiveIntensity: isAbnormal || isColossal ? 1.5 : 0.65,
    roughness: 0.22,
  });

  const napeMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xd92626,
    emissiveIntensity: 0.95,
    roughness: 0.32,
  });

  const body = new THREE.Group();
  root.add(body);

  // Articulated muscular legs with knees and toes
  const makeLeg = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * 1.15 * s, 4.4 * s, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.22 * s, 2.35 * s, 1.3 * s), skinMat);
    upper.position.y = -1.1 * s;
    const knee = new THREE.Mesh(new THREE.BoxGeometry(1.06 * s, 0.52 * s, 1.2 * s), muscleMat);
    knee.position.set(0, -2.25 * s, -0.1 * s);
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.0 * s, 2.15 * s, 1.05 * s), skinMat);
    lower.position.y = -3.28 * s;
    const calf = new THREE.Mesh(new THREE.BoxGeometry(0.9 * s, 1.15 * s, 0.45 * s), muscleMat);
    calf.position.set(0, -2.95 * s, 0.42 * s);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(1.24 * s, 0.44 * s, 1.88 * s), darkMat);
    foot.position.set(0, -4.18 * s, -0.34 * s);
    const toes = new THREE.Mesh(new THREE.BoxGeometry(1.28 * s, 0.28 * s, 0.42 * s), skinMat);
    toes.position.set(0, -4.24 * s, -1.24 * s);
    g.add(upper, knee, lower, calf, foot, toes);
    return g;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  // Broad muscular torso with pecs, abs, ribs & collarbone
  const chestW = isArmored ? 3.8 * s : isColossal ? 4.35 * s : 3.25 * s;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(chestW, 3.6 * s, 2.0 * s), skinMat);
  torso.position.set(0, 6.2 * s, 0);
  body.add(torso);

  const pecL = new THREE.Mesh(new THREE.BoxGeometry(chestW * 0.42, 1.15 * s, 0.36 * s), muscleMat);
  pecL.position.set(-chestW * 0.23, 6.85 * s, -0.98 * s);
  const pecR = new THREE.Mesh(new THREE.BoxGeometry(chestW * 0.42, 1.15 * s, 0.36 * s), muscleMat);
  pecR.position.set(chestW * 0.23, 6.85 * s, -0.98 * s);
  const spineRidge = new THREE.Mesh(new THREE.BoxGeometry(0.42 * s, 2.8 * s, 0.28 * s), muscleMat);
  spineRidge.position.set(0, 6.1 * s, 1.0 * s);
  body.add(pecL, pecR, spineRidge);

  const belly = new THREE.Mesh(
    new THREE.BoxGeometry(chestW * (isArmored ? 0.8 : 0.92), 1.85 * s, 1.9 * s),
    skinMat
  );
  belly.position.set(0, 4.88 * s, -0.16 * s);
  body.add(belly);

  if (!isArmored) {
    for (let r = 0; r < 3; r++) {
      const abL = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.36 * s, 0.18 * s), muscleMat);
      abL.position.set(-0.42 * s, (5.55 - r * 0.5) * s, -1.04 * s);
      const abR = new THREE.Mesh(new THREE.BoxGeometry(0.62 * s, 0.36 * s, 0.18 * s), muscleMat);
      abR.position.set(0.42 * s, (5.55 - r * 0.5) * s, -1.04 * s);
      body.add(abL, abR);
    }
  }

  // Head + brow ridge + ears + wild hair + articulated crimson mouth & lower jaw
  const head = new THREE.Group();
  head.position.set(0, 8.65 * s, -0.16 * s);
  body.add(head);

  const cranium = new THREE.Mesh(
    new THREE.BoxGeometry(1.8 * s, 1.95 * s, 1.8 * s),
    isArmored ? armorMat : skinMat
  );
  cranium.position.y = 0.42 * s;
  head.add(cranium);

  const browRidge = new THREE.Mesh(
    new THREE.BoxGeometry(1.88 * s, 0.28 * s, 0.34 * s),
    isArmored ? armorMat : muscleMat
  );
  browRidge.position.set(0, 0.88 * s, -0.82 * s);
  const noseBridge = new THREE.Mesh(
    new THREE.BoxGeometry(0.32 * s, 0.55 * s, 0.32 * s),
    isArmored ? armorMat : skinMat
  );
  noseBridge.position.set(0, 0.48 * s, -0.96 * s);
  const earL = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.44 * s, 0.28 * s), skinMat);
  earL.position.set(-0.96 * s, 0.42 * s, -0.05 * s);
  const earR = new THREE.Mesh(new THREE.BoxGeometry(0.18 * s, 0.44 * s, 0.28 * s), skinMat);
  earR.position.set(0.96 * s, 0.42 * s, -0.05 * s);
  head.add(browRidge, noseBridge, earL, earR);

  if (!isColossal) {
    const hairColor = isArmored ? 0xd9c282 : isAbnormal ? 0x2a2018 : 0x3b2d22;
    const hMat = new THREE.MeshStandardMaterial({ color: hairColor, roughness: 0.92 });
    const hair = new THREE.Mesh(new THREE.BoxGeometry(1.98 * s, 0.92 * s, 1.96 * s), hMat);
    hair.position.set(0, 1.18 * s, 0.1 * s);
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(1.88 * s, 1.3 * s, 0.42 * s), hMat);
    hairBack.position.set(0, 0.62 * s, 0.86 * s);
    const bangL = new THREE.Mesh(new THREE.BoxGeometry(0.45 * s, 0.55 * s, 0.28 * s), hMat);
    bangL.position.set(-0.62 * s, 0.95 * s, -0.84 * s);
    const bangR = new THREE.Mesh(new THREE.BoxGeometry(0.45 * s, 0.55 * s, 0.28 * s), hMat);
    bangR.position.set(0.62 * s, 0.95 * s, -0.84 * s);
    head.add(hair, hairBack, bangL, bangR);
  }

  // Face features on -Z (front)
  const eyeGeo = new THREE.BoxGeometry(0.36 * s, 0.24 * s, 0.18 * s);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.44 * s, 0.64 * s, -0.9 * s);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.44 * s, 0.64 * s, -0.9 * s);

  const mouthCavity = new THREE.Mesh(
    new THREE.BoxGeometry(1.22 * s, 0.52 * s, 0.3 * s),
    mouthInnerMat
  );
  mouthCavity.position.set(0, -0.06 * s, -0.84 * s);

  const upperTeeth = new THREE.Mesh(new THREE.BoxGeometry(1.08 * s, 0.14 * s, 0.14 * s), teethMat);
  upperTeeth.position.set(0, 0.1 * s, -0.95 * s);

  const jaw = new THREE.Group();
  jaw.position.set(0, -0.2 * s, -0.56 * s);
  const chin = new THREE.Mesh(
    new THREE.BoxGeometry(1.42 * s, 0.42 * s, 0.74 * s),
    isArmored ? armorMat : skinMat
  );
  chin.position.set(0, -0.18 * s, -0.08 * s);
  const lowerGums = new THREE.Mesh(new THREE.BoxGeometry(1.16 * s, 0.14 * s, 0.46 * s), mouthInnerMat);
  lowerGums.position.set(0, 0.02 * s, -0.16 * s);
  const lowerTeeth = new THREE.Mesh(new THREE.BoxGeometry(1.04 * s, 0.16 * s, 0.14 * s), teethMat);
  lowerTeeth.position.set(0, 0.06 * s, -0.37 * s);
  jaw.add(chin, lowerGums, lowerTeeth);

  head.add(leftEye, rightEye, mouthCavity, upperTeeth, jaw);

  // Glowing NAPE weak-spot slab with outer muscle frame on +Z
  const napeFrame = new THREE.Mesh(
    new THREE.BoxGeometry(1.62 * s, 1.56 * s, 0.25 * s),
    muscleMat
  );
  napeFrame.position.set(0, 7.95 * s, 0.98 * s);
  const napeMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.28 * s, 1.28 * s, 0.45 * s),
    napeMat
  );
  napeMesh.position.set(0, 7.95 * s, 1.08 * s);
  body.add(napeFrame, napeMesh);

  // Articulated Arms with Shoulder Deltoids + Hinged Forearms + Grip Anchor inside right palm
  const makeArm = (side: -1 | 1) => {
    const g = new THREE.Group();
    g.position.set(side * (chestW * 0.5 + 0.55 * s), 7.55 * s, 0);
    const deltoid = new THREE.Mesh(new THREE.BoxGeometry(1.28 * s, 1.1 * s, 1.25 * s), muscleMat);
    deltoid.position.y = -0.12 * s;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.06 * s, 2.45 * s, 1.06 * s), skinMat);
    upper.position.y = -1.2 * s;

    const forearm = new THREE.Group();
    forearm.position.set(0, -2.3 * s, 0);
    const foreMesh = new THREE.Mesh(new THREE.BoxGeometry(0.92 * s, 2.35 * s, 0.92 * s), skinMat);
    foreMesh.position.set(0, -1.12 * s, -0.08 * s);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(1.14 * s, 0.98 * s, 0.95 * s), darkMat);
    hand.position.set(0, -2.42 * s, -0.18 * s);
    const fingers = new THREE.Mesh(new THREE.BoxGeometry(1.1 * s, 0.5 * s, 0.36 * s), skinMat);
    fingers.position.set(0, -2.85 * s, -0.42 * s);
    forearm.add(foreMesh, hand, fingers);

    g.add(deltoid, upper, forearm);
    return { arm: g, forearm };
  };
  const left = makeArm(-1);
  const right = makeArm(1);
  const rightHandAnchor = new THREE.Object3D();
  rightHandAnchor.position.set(0, -2.45 * s, -0.58 * s);
  right.forearm.add(rightHandAnchor);

  body.add(left.arm, right.arm);

  // Armored Titan removable plates
  const armorPlates: THREE.Mesh[] = [];
  if (isArmored) {
    const chestPlate = new THREE.Mesh(
      new THREE.BoxGeometry(chestW * 0.96, 2.5 * s, 0.45 * s),
      armorMat
    );
    chestPlate.position.set(0, 6.5 * s, -1.08 * s);
    const leftShoulder = new THREE.Mesh(new THREE.BoxGeometry(1.56 * s, 1.2 * s, 1.56 * s), armorMat);
    leftShoulder.position.set(-chestW * 0.52, 7.8 * s, 0);
    const rightShoulder = new THREE.Mesh(new THREE.BoxGeometry(1.56 * s, 1.2 * s, 1.56 * s), armorMat);
    rightShoulder.position.set(chestW * 0.52, 7.8 * s, 0);
    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(chestW * 0.84, 1.7 * s, 0.4 * s), armorMat);
    backPlate.position.set(0, 6.1 * s, 1.08 * s);
    body.add(chestPlate, leftShoulder, rightShoulder, backPlate);
    armorPlates.push(chestPlate, leftShoulder, rightShoulder, backPlate);
  }

  // Colossal Titan glowing ribcage ridges
  if (isColossal) {
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xe6d6c3, roughness: 0.65 });
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(3.85 * s, 0.24 * s, 0.28 * s), ribMat);
      rib.position.set(0, (5.4 + i * 0.65) * s, -1.06 * s);
      body.add(rib);
    }
  }

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  return {
    root,
    body,
    head,
    jaw,
    napeMesh,
    leftArm: left.arm,
    rightArm: right.arm,
    leftForearm: left.forearm,
    rightForearm: right.forearm,
    rightHandAnchor,
    leftLeg,
    rightLeg,
    armorPlates,
    skinMat,
    eyeMat,
    napeMat,
    height: scaleHeight,
  };
}
