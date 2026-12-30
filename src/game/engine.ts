import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  LOADOUTS,
  MAP_OPTIONS,
  pickRandomBotProfile,
  WALL_HEIGHT,
  WEATHER_PRESETS,
  WORLD_HALF_SIZE,
} from './config';
import {
  createScoutRig,
  createTitanRig,
  type ScoutRig,
  type TitanKind,
  type TitanRig,
} from './models';
import type { MultiplayerClient } from './net';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import type {
  GameMode,
  GameSettings,
  HudSnapshot,
  MapId,
  MatchConfig,
  MatchResult,
  NetPlayerState,
  PlayerCustomization,
  ScoutMarkerHud,
  SquadMemberHud,
  WeatherId,
} from './types';

// Reusable scratch math objects (zero allocations inside tick loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _skyColor = new THREE.Color();
const _fogColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _dummy = new THREE.Object3D();

interface DestructibleStructure {
  id: string;
  mesh: THREE.Group;
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  isTree: boolean;
  collapseAnim: number;
  rubbleY: number;
}

interface AnchorPoint {
  x: number;
  y: number;
  z: number;
  structureId: string | null;
}

interface SupplyDepot {
  mesh: THREE.Group;
  x: number;
  z: number;
  cooldown: number;
  flareTimer: number;
}

interface TitanEntity {
  id: string;
  kind: TitanKind;
  rig: TitanRig;
  shadow: THREE.Mesh;
  height: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  dyingTimer: number;
  walkPhase: number;
  speed: number;
  hitFlash: number;
  attackCooldown: number;
  windupTimer: number;
  attackType: 'grab' | 'charge' | 'steam' | 'slam';
  crippleTimer: number;
  targetX: number;
  targetZ: number;
  roarCooldown: number;
  telegraphText: string;
  recoilTimer: number;
  stompSign: number;
  grabTargetId: string | null;
  grabTimer: number;
  grabBiteDone: boolean;
  grabChompCount: number;
}

interface OtherScout {
  id: string;
  name: string;
  isBot: boolean;
  rig: ScoutRig;
  leftLine: THREE.Line;
  rightLine: THREE.Line;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  kills: number;
  deaths: number;
  score: number;
  alive: boolean;
  respawnTimer: number;
  cloak: PlayerCustomization['cloak'];
  blade: PlayerCustomization['blade'];
  scarf: PlayerCustomization['scarf'];
  loadout: PlayerCustomization['loadout'];
  leftHook: THREE.Vector3 | null;
  rightHook: THREE.Vector3 | null;
  slashTimer: number;
  boostTimer: number;
  attackCooldown: number;
  aiPhase: number;
  aiTargetId: string | null;
  aiState: 'approach' | 'flank_nape' | 'strike' | 'evade' | 'supply' | 'duel';
  aiStateTimer: number;
  gas: number;
  spears: number;
  spearCooldown: number;
  strafeDir: number;
  visualYaw: number;
  runCycle: number;
  eaten: boolean;
  grabbedByTitanId: string | null;
  leftHookTimer: number;
  rightHookTimer: number;
  leftHookTitanId: string | null;
  rightHookTitanId: string | null;
  leftHookStructureId: string | null;
  rightHookStructureId: string | null;
  passTimer: number;
  passDirX: number;
  passDirY: number;
  passDirZ: number;
  spinRoll: number;
  hookToggle: number;
}

interface SpearProjectile {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  ownerId: string;
  active: boolean;
}

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
  color: THREE.Color;
}

export interface TouchInputState {
  moveX: number;
  moveY: number;
  hookHeld: boolean;
  boostHeld: boolean;
  upHeld?: boolean;
  downHeld?: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMatchEnd: (result: MatchResult) => void;
  onPauseRequest: () => void;
  onReady?: () => void;
}

const WEATHER_ORDER: Array<Exclude<WeatherId, 'dynamic'>> = ['clear', 'sunset', 'rain', 'fog'];

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class WingsOfSteelEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private net: MultiplayerClient;
  private sound = new SoundEngine();

  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTextureSet;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;

  private worldGroup = new THREE.Group();
  private structures: DestructibleStructure[] = [];
  private anchors: AnchorPoint[] = [];
  private supplies: SupplyDepot[] = [];
  private titans: TitanEntity[] = [];
  private others: Map<string, OtherScout> = new Map();
  private spears: SpearProjectile[] = [];

  // Particle InstancedMesh pool
  private particleCount = 160;
  private particles: Particle[] = [];
  private particleMesh: THREE.InstancedMesh;

  // Rain streaks
  private rainLines: THREE.LineSegments;
  private rainPos: Float32Array;
  private rainCount = 260;

  // Shockwave ring for Colossal Boss slam
  private shockwaveRing: THREE.Mesh;
  private shockwaveActive = false;
  private shockwaveRadius = 1;
  private shockwaveMaxRadius = 48;
  private shockwaveOrigin = new THREE.Vector3();

  // Local player
  private localRig: ScoutRig;
  private localShadow: THREE.Mesh;
  private previewPlatform: THREE.Mesh;
  private localLeftLine: THREE.Line;
  private localRightLine: THREE.Line;
  private localHookedLeft = false;
  private localHookedRight = false;
  private localLeftTarget = new THREE.Vector3();
  private localRightTarget = new THREE.Vector3();
  private localLeftTitanId: string | null = null;
  private localRightTitanId: string | null = null;

  private playerPos = new THREE.Vector3(0, 14, 58);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private playerVisualYaw = 0;
  private playerPitch = -0.1;
  private playerRunCycle = 0;
  private playerOnGround = false;
  private wasOnGround = false;
  private playerSquash = 0;
  private playerStepSign = 1;
  private slashSide = 1;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private hqHp = 1000;
  private hqMaxHp = 1000;
  private hqDamageTimer = 0;

  private hp = 100;
  private maxHp = 100;
  private gas = 100;
  private maxGas = 100;
  private blade = 100;
  private maxBlade = 100;
  private bladeStocks = 4;
  private spearsCount = 3;
  private maxSpears = 3;
  private spearCooldown = 0;
  private slashCooldown = 0;
  private slashAnimTimer = 0;
  private playerInvuln = 0;
  private respawnTimer = 0;
  private playerGrabbedByTitanId: string | null = null;
  private playerEaten = false;
  private playerStrugglePhase = 0;
  private kills = 0;
  private deaths = 0;
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private bestCombo = 0;
  private bossDamageDealt = 0;
  private buildingsDestroyed = 0;
  private maxSpeedKmh = 0;

  // State machine
  private mode: 'title' | 'preview' | 'playing' | 'paused' | 'ended' = 'title';
  private matchConfig: MatchConfig = {
    mode: 'coop',
    mapId: 'shiganshina',
    weather: 'dynamic',
    online: false,
    roomCode: null,
    fillBots: true,
    targetKills: 8,
  };
  private customization: PlayerCustomization;
  private settings: GameSettings;

  // Weather & Lighting transition
  private weatherTarget: Exclude<WeatherId, 'dynamic'> = 'clear';
  private weatherIndex = 0;
  private weatherTimer = 0;
  private currentRainAlpha = 0;
  private lightningFlash = 0;
  private nextLightning = 8;

  // Waves / Match tracking
  private wave = 1;
  private maxWaves = 3;
  private endlessActive = false;
  private spectating = false;
  private spectateFollowId: string | null = null;
  private spectatePos = new THREE.Vector3(0, 32, 74);
  private spectateVel = new THREE.Vector3(0, 0, 0);
  private elapsedTime = 0;
  private matchTimeLimit = 240;
  private readyEmitted = false;
  private hitstopTimer = 0;
  private cameraShake = 0;
  private hitMarkerSeq = 0;
  private hitMarkerCrit = false;
  private damageSeq = 0;
  private eventBanner = '';
  private eventBannerTimer = 0;
  private titleFlyAngle = 0;
  private previewYaw = 0;
  private nextTitanUid = 1;
  private lastHudEmit = 0;
  private currentMapId: MapId = 'shiganshina';

  // Input
  private heldKeys = new Set<string>();
  private touch: TouchInputState = { moveX: 0, moveY: 0, hookHeld: false, boostHeld: false };
  private rightMouseHeld = false;
  private isDraggingLook = false;
  private lookPointerId: number | null = null;
  private pointerDownTime = 0;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private previewDragging = false;

  // Animation loop
  private frameId = 0;
  private lastTime = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    net: MultiplayerClient,
    customization: PlayerCustomization,
    settings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.net = net;
    this.customization = { ...customization };
    this.settings = { ...settings };
    this.callbacks = callbacks;

    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.applyQualitySettings();
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && settings.quality !== 'battery';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Handle WebGL context loss safely
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(WEATHER_PRESETS.clear.skyHex);
    this.fog = new THREE.FogExp2(WEATHER_PRESETS.clear.fogHex, WEATHER_PRESETS.clear.fogDensity);
    this.scene.fog = this.fog;

    // Studio RoomEnvironment IBL for realistic steel blades & titan armor reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(70, aspect, 0.4, 520);

    // Three-point warm/cool outdoor rig
    this.hemiLight = new THREE.HemisphereLight(
      WEATHER_PRESETS.clear.hemiSky,
      WEATHER_PRESETS.clear.hemiGround,
      WEATHER_PRESETS.clear.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(
      WEATHER_PRESETS.clear.sunHex,
      WEATHER_PRESETS.clear.sunIntensity
    );
    this.sunLight.position.set(85, 130, 65);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    const d = 82;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 15;
    this.sunLight.shadow.camera.far = 260;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x9bc4e8, 0.55);
    this.rimLight.position.set(-70, 55, -85);
    this.scene.add(this.rimLight);

    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.scene.add(this.worldGroup);

    // Local scout rig & contact shadow
    this.localRig = createScoutRig(
      customization.cloak,
      customization.blade,
      customization.scarf,
      customization.hairColor
    );
    this.scene.add(this.localRig.root);

    this.localShadow = this.makeShadowMesh(1.8);
    this.scene.add(this.localShadow);

    // Stone pedestal platform visible only in Customize preview mode
    this.previewPlatform = new THREE.Mesh(
      new THREE.CylinderGeometry(2.3, 2.65, 0.7, 20),
      new THREE.MeshStandardMaterial({
        map: this.textures.wallStone,
        color: 0xb7ae9e,
        roughness: 0.85,
        metalness: 0.08,
      })
    );
    this.previewPlatform.position.set(0, 14.15, 42);
    this.previewPlatform.visible = false;
    this.scene.add(this.previewPlatform);

    this.localLeftLine = this.makeCableLine(0xeef4fa);
    this.localRightLine = this.makeCableLine(0xeef4fa);
    this.scene.add(this.localLeftLine, this.localRightLine);

    // Shockwave ring
    const ringGeo = new THREE.RingGeometry(0.75, 1.0, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.shockwaveRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffb366,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.shockwaveRing.position.y = 0.45;
    this.shockwaveRing.visible = false;
    this.scene.add(this.shockwaveRing);

    // Pooled instanced particles
    const pGeo = new THREE.BoxGeometry(1, 1, 1);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 });
    this.particleMesh = new THREE.InstancedMesh(pGeo, pMat, this.particleCount);
    this.particleMesh.frustumCulled = false;
    this.particleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.scene.add(this.particleMesh);
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        x: 0, y: -999, z: 0,
        vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1,
        size: 0.5, gravity: 0,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, new THREE.Color(0xffffff));
    }

    // Rain streak buffer
    this.rainPos = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 110;
      const ry = Math.random() * 65;
      const rz = (Math.random() - 0.5) * 110;
      this.rainPos[i * 6] = rx;
      this.rainPos[i * 6 + 1] = ry;
      this.rainPos[i * 6 + 2] = rz;
      this.rainPos[i * 6 + 3] = rx - 0.4;
      this.rainPos[i * 6 + 4] = ry - 2.6;
      this.rainPos[i * 6 + 5] = rz - 0.2;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xd0e2f0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);

    // Pre-allocate thunder spear projectiles
    const spearGeo = new THREE.CylinderGeometry(0.14, 0.14, 2.2, 6);
    spearGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const spearMat = new THREE.MeshStandardMaterial({
        color: 0x3b424c,
        emissive: 0xff9f2e,
        emissiveIntensity: 0.75,
        metalness: 0.65,
        roughness: 0.35,
      });
      const mesh = new THREE.Mesh(spearGeo, spearMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.spears.push({
        mesh,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        ownerId: '',
        active: false,
      });
    }

    // Build initial title screen Shiganshina diorama
    this.buildMap('shiganshina');
    this.spawnTitleShowcaseTitans();
    this.weatherTarget = 'sunset';

    // Bind network listeners
    this.bindNetEvents();

    // Bind input & resize listeners
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.sound.setMuted(settings.muted);
    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private makeShadowMesh(radius: number): THREE.Mesh {
    const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: this.textures.contactShadow,
      transparent: true,
      depthWrite: false,
      opacity: 0.55,
    });
    const m = new THREE.Mesh(geo, mat);
    m.position.y = 0.08;
    return m;
  }

  private makeCableLine(color: number): THREE.Line {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.88 });
    const line = new THREE.Line(geo, mat);
    line.visible = false;
    line.frustumCulled = false;
    return line;
  }

  private applyQualitySettings() {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      return;
    }
    const q = this.settings.quality;
    if (q === 'battery') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.1));
      this.renderer.shadowMap.enabled = false;
    } else if (q === 'high') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.shadowMap.enabled = true;
    } else {
      const isMobile = window.innerWidth < 900 || navigator.maxTouchPoints > 0;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.4 : 1.75));
      this.renderer.shadowMap.enabled = true;
    }
  }

  public updateSettings(next: GameSettings) {
    this.settings = { ...next };
    this.applyQualitySettings();
    this.sunLight.castShadow = !this.isSoftwareGl && next.quality !== 'battery';
    this.sound.setMuted(next.muted);
  }

  public updateCustomization(next: PlayerCustomization) {
    this.customization = { ...next };
    this.localRig.updateAppearance(next.cloak, next.blade, next.scarf, next.hairColor);
  }

  private resetRigPose(rig: ScoutRig) {
    rig.root.rotation.set(0, 0, 0);
    rig.body.position.set(0, 0, 0);
    rig.body.rotation.set(0, 0, 0);
    rig.body.scale.set(1, 1, 1);
    rig.leftLeg.rotation.set(0, 0, 0);
    rig.rightLeg.rotation.set(0, 0, 0);
    rig.leftArm.rotation.set(-0.35, 0, 0);
    rig.rightArm.rotation.set(-0.35, 0, 0);
    rig.cape.rotation.set(-0.24, 0, 0);
    rig.capeLeft.rotation.set(0, 0.22, -0.08);
    rig.capeRight.rotation.set(0, -0.22, 0.08);
    rig.scarfTail.rotation.set(-0.32, 0, 0);
    rig.scarfTip.rotation.set(-0.18, 0, 0);
    rig.bladeSlashArc.visible = false;
  }

  public setPreviewMode(enabled: boolean) {
    if (this.mode === 'playing' || this.mode === 'paused') return;
    this.mode = enabled ? 'preview' : 'title';
    this.previewDragging = false;
    this.lookPointerId = null;
    if (enabled) {
      this.previewPlatform.visible = true;
      this.previewPlatform.position.set(0, 14.15, 42);
      this.localRig.root.position.set(0, 14.5, 42);
      this.resetRigPose(this.localRig);
      this.previewYaw = 0.25;
      this.localRig.root.rotation.y = this.previewYaw;
      this.localLeftLine.visible = false;
      this.localRightLine.visible = false;
      this.localShadow.visible = true;
      this.localShadow.position.set(0, 14.52, 42);
      (this.localShadow.material as THREE.MeshBasicMaterial).opacity = 0.55;
    } else {
      this.previewPlatform.visible = false;
      this.localShadow.visible = true;
    }
  }

  public setTouchInput(partial: Partial<TouchInputState>) {
    Object.assign(this.touch, partial);
  }

  public triggerHookButton(down: boolean) {
    this.sound.unlock();
    this.touch.hookHeld = down;
    if (down && this.mode === 'playing') {
      if (this.spectating || this.playerGrabbedByTitanId || this.playerEaten || this.respawnTimer > 0) return;
      this.fireDualHooks();
    } else if (!down) {
      this.releaseHooks();
    }
  }

  public triggerSlash() {
    this.sound.unlock();
    if (this.mode !== 'playing' || this.spectating || this.respawnTimer > 0 || this.playerGrabbedByTitanId || this.playerEaten) return;
    if (this.slashCooldown > 0) return;
    this.performSlash();
  }

  public triggerSpear() {
    this.sound.unlock();
    if (this.mode !== 'playing' || this.spectating || this.respawnTimer > 0 || this.playerGrabbedByTitanId || this.playerEaten) return;
    this.fireThunderSpear();
  }

  public triggerRefillOrJump() {
    this.sound.unlock();
    if (this.mode !== 'playing' || this.spectating || this.playerGrabbedByTitanId || this.playerEaten) return;
    this.jumpBufferTimer = 0.14;
  }

  public startMatch(config: MatchConfig) {
    this.sound.unlock();
    this.matchConfig = { ...config };
    this.buildMap(config.mapId);
    this.clearTitansAndOthers();

    // Apply loadout stats
    const spec = LOADOUTS[this.customization.loadout];
    this.maxHp = spec.maxHp;
    this.hp = spec.maxHp;
    this.maxGas = spec.maxGas;
    this.gas = spec.maxGas;
    this.maxBlade = spec.maxBlade;
    this.blade = spec.maxBlade;
    this.bladeStocks = spec.bladeStocks;
    this.maxSpears = spec.maxSpears;
    this.spearsCount = spec.maxSpears;
    this.spearCooldown = 0;
    this.slashCooldown = 0;
    this.respawnTimer = 0;
    this.playerInvuln = 1.5;
    this.playerGrabbedByTitanId = null;
    this.playerEaten = false;
    this.playerStrugglePhase = 0;

    this.kills = 0;
    this.deaths = 0;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.bestCombo = 0;
    this.bossDamageDealt = 0;
    this.buildingsDestroyed = 0;
    this.maxSpeedKmh = 0;
    this.elapsedTime = 0;
    this.wave = 1;
    this.endlessActive = config.mode === 'survival';
    this.spectating = false;
    this.spectateFollowId = null;
    this.spectateVel.set(0, 0, 0);
    this.hqMaxHp = 1000;
    this.hqHp = 1000;
    this.hqDamageTimer = 0;
    this.maxWaves =
      config.mode === 'boss' || config.mode === 'custom'
        ? 1
        : config.mode === 'survival'
          ? 999
          : config.mode === 'coop' || config.mode === 'defense'
            ? 3
            : 1;
    this.matchTimeLimit =
      config.mode === 'pvp'
        ? 180
        : config.mode === 'boss'
          ? 240
          : config.mode === 'survival'
            ? 900
            : config.mode === 'custom'
              ? 600
              : 300;
    this.shockwaveActive = false;
    this.shockwaveRing.visible = false;
    this.previewPlatform.visible = false;
    this.slashAnimTimer = 0;
    this.playerRunCycle = 0;
    this.playerSquash = 0;
    this.wasOnGround = false;
    this.lookPointerId = null;
    this.isDraggingLook = false;

    // Reset pooled thunder spears cleanly
    for (const sp of this.spears) {
      sp.active = false;
      sp.mesh.visible = false;
      sp.life = 0;
      sp.ownerId = '';
    }

    this.localRig.updateAppearance(
      this.customization.cloak,
      this.customization.blade,
      this.customization.scarf,
      this.customization.hairColor
    );

    // Spawn player at safe southern avenue facing north with clean pose
    this.playerPos.set(0, 14, 72);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = 0;
    this.playerVisualYaw = 0;
    this.playerPitch = -0.08;
    this.releaseHooks();
    this.resetRigPose(this.localRig);
    this.localRig.root.position.copy(this.playerPos);
    this.localRig.root.visible = true;
    this.localShadow.visible = true;

    // Weather setup
    if (config.weather === 'dynamic') {
      this.weatherIndex = 0;
      this.weatherTarget = 'clear';
      this.weatherTimer = 35;
    } else {
      this.weatherTarget = config.weather;
      this.weatherTimer = 9999;
    }

    // Spawn teammates / bots
    if (config.online && this.net.currentRoom) {
      for (const p of this.net.currentRoom.players) {
        if (p.id === this.net.clientId) continue;
        this.spawnOtherScout(p.id, p.name, false, p.cloak, 'standard', 'ivory', p.loadout, '#2a241f');
      }
    }

    // Spawn teammates / bots with random non-anime callsigns
    const usedBotNames = new Set<string>([this.customization.callsign]);
    for (const o of this.others.values()) usedBotNames.add(o.name);

    if (config.mode === 'custom') {
      const targetTeammates = Math.max(0, Math.min(7, Math.round(config.customTeammates ?? 3)));
      const needed = Math.max(0, targetTeammates - this.others.size);
      for (let i = 0; i < needed; i++) {
        const bot = pickRandomBotProfile(i, usedBotNames);
        this.spawnOtherScout(
          `bot-${i + 1}`,
          bot.name,
          true,
          bot.cloak,
          bot.blade,
          bot.scarf,
          bot.loadout,
          bot.hairColor
        );
      }
    } else if (config.fillBots) {
      const needed = Math.max(0, 3 - this.others.size);
      for (let i = 0; i < needed; i++) {
        const bot = pickRandomBotProfile(i, usedBotNames);
        this.spawnOtherScout(
          `bot-${i + 1}`,
          bot.name,
          true,
          bot.cloak,
          bot.blade,
          bot.scarf,
          bot.loadout,
          bot.hairColor
        );
      }
    }

    // Spawn initial enemies
    if (config.mode === 'coop') {
      this.spawnWave(1);
      this.showBanner('Wave 1 · Clear Titans');
    } else if (config.mode === 'boss') {
      this.spawnTitan('armored', 0, -52, 23);
      this.spawnTitan('pure', -42, -32, 11);
      this.spawnTitan('pure', 42, -32, 11);
      this.sound.playTitanRoar();
      this.showBanner('Boss Raid · Break Armor with Thunder Spears');
    } else if (config.mode === 'survival') {
      this.spawnSurvivalWave(1);
      this.showBanner('Survival Wave 1 · Hold Out');
    } else if (config.mode === 'defense') {
      this.spawnWave(1);
      this.showBanner('District Defense · Protect Supply HQ');
    } else if (config.mode === 'custom') {
      this.spawnCustomTitans(config);
      const count = Math.max(1, Math.min(25, Math.round(config.customTitans ?? 10)));
      const mates = Math.max(0, Math.min(7, Math.round(config.customTeammates ?? 3)));
      this.showBanner(`Custom Match · ${count} Titans · ${mates} Allies`);
    } else {
      this.showBanner(`Deathmatch · First to ${config.targetKills} Kills`);
    }

    this.mode = 'playing';
    this.emitHud();
  }

  public setPaused(paused: boolean) {
    if (this.mode === 'playing' && paused) {
      this.mode = 'paused';
      this.heldKeys.clear();
      this.rightMouseHeld = false;
      this.touch.hookHeld = false;
      this.touch.boostHeld = false;
      this.sound.updateAmbience(0, this.currentRainAlpha * 0.4);
    } else if (this.mode === 'paused' && !paused) {
      this.mode = 'playing';
      this.lastTime = performance.now();
    }
  }

  public startSpectatorMatch(config: MatchConfig) {
    // Ensure there are always bots fighting Titans when launching straight into Spectator mode
    const specCfg: MatchConfig = {
      ...config,
      fillBots: true,
      customTeammates:
        config.mode === 'custom'
          ? Math.max(2, Math.min(7, Math.round(config.customTeammates ?? 3)))
          : config.customTeammates,
    };
    this.startMatch(specCfg);
    this.spectating = true;
    this.spectateFollowId = null;
    this.spectatePos.set(0, 32, 74);
    this.spectateVel.set(0, 0, 0);
    this.playerYaw = 0;
    this.playerPitch = -0.22;
    this.localRig.root.visible = false;
    this.localLeftLine.visible = false;
    this.localRightLine.visible = false;
    this.localShadow.visible = false;
    this.camera.position.copy(this.spectatePos);
    this.showBanner('Spectator Mode · Free Cam', 2.4);
    this.emitHud();
  }

  public continueToEndless() {
    if (this.mode !== 'ended') return;
    this.sound.unlock();
    this.endlessActive = true;
    this.spectating = false;
    this.spectateFollowId = null;
    this.mode = 'playing';
    this.wave++;
    this.maxWaves = 999;
    this.matchTimeLimit = this.elapsedTime + 900;
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    this.touch.hookHeld = false;
    this.touch.boostHeld = false;
    this.releaseHooks();
    this.respawnEatenScoutsNextRound();

    // Resupply bonus so transitioning into Endless feels crisp & heroic
    const spec = LOADOUTS[this.customization.loadout];
    this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.45));
    this.gas = this.maxGas;
    this.blade = this.maxBlade;
    this.bladeStocks = Math.max(this.bladeStocks, spec.bladeStocks);
    this.spearsCount = this.maxSpears;
    this.playerInvuln = 2.0;
    this.localRig.root.visible = true;
    this.localShadow.visible = true;

    this.spawnSurvivalWave(Math.max(2, this.wave));
    this.showBanner(`Endless Mode · Wave ${this.wave}`, 3.0);
    this.lastTime = performance.now();
    this.emitHud();
  }

  public toggleSpectator(enable?: boolean) {
    const next = enable !== undefined ? enable : !this.spectating;
    this.spectating = next;
    this.spectateFollowId = null;
    this.spectateVel.set(0, 0, 0);
    this.releaseHooks();
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    if (next) {
      this.spectatePos.copy(this.camera.position);
      this.spectatePos.y = Math.max(this.spectatePos.y, 22);
      this.localRig.root.visible = false;
      this.localLeftLine.visible = false;
      this.localRightLine.visible = false;
      this.localShadow.visible = false;
      this.showBanner('Spectator Mode · Free Cam', 2.0);
    } else if (!this.playerEaten && this.respawnTimer <= 0) {
      this.localRig.root.visible = true;
      this.localShadow.visible = true;
      this.playerInvuln = 1.6;
      this.showBanner('Back in Combat', 1.6);
    }
    this.emitHud();
  }

  public cycleSpectateTarget(dir: 1 | -1 | 0) {
    if (!this.spectating) return;
    if (dir === 0) {
      this.spectateFollowId = null;
      this.spectatePos.copy(this.camera.position);
      this.spectateVel.set(0, 0, 0);
      this.showBanner('Free Cam', 1.2);
      this.emitHud();
      return;
    }
    const candidates = Array.from(this.others.values()).filter((o) => o.alive && !o.eaten);
    if (candidates.length === 0) {
      this.spectateFollowId = null;
      this.emitHud();
      return;
    }
    const idx = candidates.findIndex((o) => o.id === this.spectateFollowId);
    const nextIdx = idx < 0 ? 0 : (idx + dir + candidates.length) % candidates.length;
    this.spectateFollowId = candidates[nextIdx].id;
    this.showBanner(`Following ${candidates[nextIdx].name}`, 1.4);
    this.emitHud();
  }

  public returnToTitle() {
    this.mode = 'title';
    this.endlessActive = false;
    this.spectating = false;
    this.spectateFollowId = null;
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    this.releaseHooks();
    this.buildMap('shiganshina');
    this.clearTitansAndOthers();
    this.spawnTitleShowcaseTitans();
    this.weatherTarget = 'sunset';
    this.sound.updateAmbience(0, 0);
  }

  private bindNetEvents() {
    this.net.setListeners({
      onPlayerState: (st: NetPlayerState) => {
        if (st.id === this.net.clientId) return;
        let other = this.others.get(st.id);
        if (!other) {
          other = this.spawnOtherScout(
            st.id,
            st.name,
            false,
            st.cloak,
            st.blade,
            st.scarf,
            st.loadout,
            st.hairColor
          );
        }
        other.x = st.pos.x;
        other.y = st.pos.y;
        other.z = st.pos.z;
        other.vx = st.vel.x;
        other.vy = st.vel.y;
        other.vz = st.vel.z;
        other.yaw = st.yaw;
        other.pitch = st.pitch;
        other.hp = st.hp;
        other.maxHp = st.maxHp;
        other.kills = st.kills;
        other.deaths = st.deaths;
        other.score = st.score;
        other.alive = st.alive;
        other.leftHook = st.leftHook ? new THREE.Vector3(st.leftHook.x, st.leftHook.y, st.leftHook.z) : null;
        other.rightHook = st.rightHook ? new THREE.Vector3(st.rightHook.x, st.rightHook.y, st.rightHook.z) : null;
        other.slashTimer = st.slashing ? 0.16 : 0;
        other.boostTimer = st.boosting ? 0.1 : 0;
      },
      onPlayerLeft: (id) => {
        const o = this.others.get(id);
        if (o) {
          this.scene.remove(o.rig.root, o.leftLine, o.rightLine);
          this.others.delete(id);
        }
      },
      onBuildingDamage: (buildingId, destroyed, hp) => {
        const st = this.structures.find((s) => s.id === buildingId);
        if (st && !st.destroyed) {
          st.hp = hp;
          if (destroyed) this.destroyStructure(st, false);
        }
      },
      onTitanKill: (titanId) => {
        const t = this.titans.find((x) => x.id === titanId && x.alive);
        if (t) this.killTitan(t, false, false);
      },
      onPvpHit: (targetId, _attackerId, damage) => {
        if (targetId === this.net.clientId && this.mode === 'playing') {
          this.damagePlayer(damage);
        }
      },
      onBossDamage: (amount, armorHit) => {
        const boss = this.titans.find((t) => t.alive && (t.kind === 'armored' || t.kind === 'colossal'));
        if (!boss) return;
        if (armorHit && boss.armor > 0) {
          boss.armor = Math.max(0, boss.armor - amount);
          if (boss.armor === 0) this.shatterBossArmor(boss);
        } else {
          boss.hp = Math.max(0, boss.hp - amount);
          if (boss.hp <= 0) this.killTitan(boss, false, false);
        }
      },
      onWeatherSync: (weather) => {
        this.weatherTarget = weather;
      },
    });
  }

  private showBanner(text: string, duration = 2.6) {
    this.eventBanner = text;
    this.eventBannerTimer = duration;
  }

  private clearTitansAndOthers() {
    for (const t of this.titans) {
      this.scene.remove(t.rig.root, t.shadow);
    }
    this.titans = [];
    for (const o of this.others.values()) {
      this.scene.remove(o.rig.root, o.leftLine, o.rightLine);
    }
    this.others.clear();
  }

  private buildMap(mapId: MapId) {
    this.currentMapId = mapId;
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    this.structures = [];
    this.anchors = [];
    this.supplies = [];

    const meta = MAP_OPTIONS.find((m) => m.id === mapId) ?? MAP_OPTIONS[0];

    // Expansive ground extending past outer walls so there's never an empty void edge
    const groundTex =
      mapId === 'forest'
        ? this.textures.groundForest
        : mapId === 'plain'
          ? this.textures.groundPlain
          : this.textures.groundCobble;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(1100, 1100),
      new THREE.MeshStandardMaterial({
        map: groundTex,
        color: meta.groundTint,
        roughness: 0.92,
        metalness: 0.02,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.worldGroup.add(ground);

    // Towering Maria-style perimeter walls for Shiganshina & Plain, dense giant ridge for Forest
    const wallMat = new THREE.MeshStandardMaterial({
      map: this.textures.wallStone,
      color: meta.wallColor,
      roughness: 0.88,
      metalness: 0.04,
    });
    const wallThick = 16;
    const wallSpan = WORLD_HALF_SIZE * 2 + wallThick;

    const addWall = (x: number, z: number, w: number, d: number, h: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
      m.position.set(x, h / 2, z);
      m.receiveShadow = true;
      this.worldGroup.add(m);
      // Add top battlement rim
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 1.5, 2.2, d + 1.5), wallMat);
      cap.position.set(x, h + 0.5, z);
      this.worldGroup.add(cap);
      // Add periodic grapple anchors flush on the INNER wall face (fixes sky-hook axis swap bug!)
      const steps = 6;
      for (let i = 0; i <= steps; i++) {
        const t = -0.45 + (i / steps) * 0.9;
        const ax = w > d ? x + t * w : x + (x > 0 ? -w / 2 - 0.5 : w / 2 + 0.5);
        const az = d > w ? z + t * d : z + (z > 0 ? -d / 2 - 0.5 : d / 2 + 0.5);
        this.anchors.push({ x: ax, y: h * 0.72, z: az, structureId: null });
        this.anchors.push({ x: ax, y: h * 0.42, z: az, structureId: null });
      }
    };

    if (mapId !== 'forest') {
      addWall(0, -WORLD_HALF_SIZE - wallThick / 2, wallSpan, wallThick, WALL_HEIGHT);
      addWall(0, WORLD_HALF_SIZE + wallThick / 2, wallSpan, wallThick, WALL_HEIGHT);
      addWall(-WORLD_HALF_SIZE - wallThick / 2, 0, wallThick, wallSpan, WALL_HEIGHT);
      addWall(WORLD_HALF_SIZE + wallThick / 2, 0, wallThick, wallSpan, WALL_HEIGHT);
    }

    // Distant horizon mountain ridge ring for natural depth fade-off
    const mountainMat = new THREE.MeshStandardMaterial({
      color: mapId === 'forest' ? 0x354032 : 0x5d5b54,
      roughness: 0.98,
    });
    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * Math.PI * 2;
      const dist = 320 + (i % 3) * 42;
      const h = 75 + ((i * 29) % 70);
      const r = 65 + ((i * 19) % 35);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mountainMat);
      peak.position.set(Math.cos(ang) * dist, h / 2 - 4, Math.sin(ang) * dist);
      peak.rotation.y = ang;
      this.worldGroup.add(peak);
    }

    // Shared building & tree materials
    const houseMat = new THREE.MeshStandardMaterial({
      map: this.textures.housePlaster,
      roughness: 0.85,
      metalness: 0.03,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      map: this.textures.roofTile,
      roughness: 0.78,
      metalness: 0.04,
    });
    const barkMat = new THREE.MeshStandardMaterial({
      map: this.textures.treeBark,
      roughness: 0.94,
    });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0x2d4d2c,
      roughness: 0.9,
    });

    if (mapId === 'shiganshina') {
      // Central Clock Tower landmark
      this.addDestructibleHouse('clock-tower', 0, 0, 14, 14, 42, houseMat, roofMat, true);

      // Grid of European half-timber masonry houses with wide main avenues
      let idx = 0;
      for (let gx = -135; gx <= 135; gx += 44) {
        for (let gz = -135; gz <= 135; gz += 44) {
          // Leave central plaza and main north-south avenue open
          if (Math.abs(gx) < 28 && Math.abs(gz) < 28) continue;
          if (Math.abs(gx) < 24 && gz > 20) continue;
          if (Math.abs(gx) < 24 && gz < -30) continue;
          idx++;
          const jitterX = Math.sin(idx * 12.7) * 5;
          const jitterZ = Math.cos(idx * 7.3) * 5;
          const w = 13 + (idx % 4) * 3;
          const d = 12 + ((idx * 3) % 4) * 3;
          const h = 14 + (idx % 5) * 4.5;
          this.addDestructibleHouse(`house-${idx}`, gx + jitterX, gz + jitterZ, w, d, h, houseMat, roofMat, false);
        }
      }

      // Street lanterns & warm glowing sconces lining the main avenues for atmosphere
      const lampPostMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.5, metalness: 0.65 });
      const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffc66d });
      const bannerMat = new THREE.MeshStandardMaterial({ color: 0x2f5d4a, roughness: 0.85, side: THREE.DoubleSide });
      for (let lz = -110; lz <= 110; lz += 44) {
        for (const side of [-1, 1] as const) {
          const lx = side * 20;
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 7.2, 6), lampPostMat);
          post.position.set(lx, 3.6, lz);
          const lantern = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.62), lampGlowMat);
          lantern.position.set(lx, 7.35, lz);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.6, 0.45, 4), lampPostMat);
          cap.position.set(lx, 7.9, lz);
          cap.rotation.y = Math.PI / 4;
          const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 2.5), bannerMat);
          banner.position.set(lx - side * 0.65, 5.2, lz);
          this.worldGroup.add(post, lantern, cap, banner);
        }
      }
    } else if (mapId === 'forest') {
      // Ring of outer giant trees framing the forest arena
      for (let i = 0; i < 28; i++) {
        const ang = (i / 28) * Math.PI * 2;
        this.addGiantTree(`outer-tree-${i}`, Math.cos(ang) * 195, Math.sin(ang) * 195, 7.5, 68, barkMat, canopyMat);
      }
      // Interior Giant Tree Forest lanes
      let idx = 0;
      for (let gx = -140; gx <= 140; gx += 46) {
        for (let gz = -140; gz <= 140; gz += 46) {
          if (Math.abs(gx) < 20 && gz > 40) continue;
          idx++;
          const ox = Math.sin(idx * 9.1) * 11;
          const oz = Math.cos(idx * 11.4) * 11;
          const rad = 3.8 + (idx % 3) * 0.9;
          const h = 48 + (idx % 4) * 7;
          this.addGiantTree(`tree-${idx}`, gx + ox, gz + oz, rad, h, barkMat, canopyMat);
        }
      }
      // A few destructible timber ranger towers
      this.addDestructibleHouse('tower-1', -42, 0, 9, 9, 26, houseMat, roofMat, true);
      this.addDestructibleHouse('tower-2', 42, 0, 9, 9, 26, houseMat, roofMat, true);
      this.addDestructibleHouse('tower-3', 0, -68, 10, 10, 28, houseMat, roofMat, true);
    } else {
      // Frontier Outpost: ruined watchtowers, central stone keep, and boulders
      this.addDestructibleHouse('keep-center', 0, -18, 16, 16, 32, houseMat, roofMat, true);
      const towerCoords = [
        [-72, -72], [72, -72], [-72, 72], [72, 72],
        [-115, 0], [115, 0], [0, -118], [0, 118],
        [-48, 22], [48, 22], [-56, -12], [56, -12],
      ];
      towerCoords.forEach(([tx, tz], i) => {
        this.addDestructibleHouse(`outpost-${i}`, tx, tz, 11, 11, 22 + (i % 3) * 6, houseMat, roofMat, i < 4);
      });
      // Large grapple rocks/ruin pillars
      const rockMat = new THREE.MeshStandardMaterial({ color: 0x6f6a60, roughness: 0.96 });
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const dist = 85 + (i % 3) * 32;
        const rx = Math.cos(ang) * dist;
        const rz = Math.sin(ang) * dist;
        const rh = 10 + (i % 4) * 5;
        const rockGroup = new THREE.Group();
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(rh * 0.65, 0), rockMat);
        rock.position.set(rx, rh * 0.38, rz);
        rock.rotation.set(i * 0.4, i * 1.1, 0);
        rock.castShadow = true;
        rock.receiveShadow = true;
        rockGroup.add(rock);
        const rockId = `rock-${i}`;
        const rockRad = rh * 0.56;
        this.worldGroup.add(rockGroup);
        this.structures.push({
          id: rockId,
          mesh: rockGroup,
          x: rx,
          z: rz,
          halfW: rockRad,
          halfD: rockRad,
          height: rh * 0.85,
          hp: 99999,
          maxHp: 99999,
          destroyed: false,
          isTree: true,
          collapseAnim: 0,
          rubbleY: 0,
        });
        this.anchors.push({ x: rx, y: rh * 0.96, z: rz, structureId: rockId });
      }
    }

    // 6 Green-Flare Supply Depots (Gas + Blade + Spear refills)
    const depotSpots = [
      [-65, 65], [65, 65], [-92, -18], [92, -18], [-55, -108], [55, -108],
    ];
    depotSpots.forEach(([sx, sz]) => this.addSupplyDepot(sx, sz));
  }

  private addDestructibleHouse(
    id: string,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    wallMat: THREE.Material,
    roofMat: THREE.Material,
    isTower: boolean
  ) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
    body.position.y = h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Pitched roof pyramid/cone
    const roofH = isTower ? 11 : 6.5;
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(w, d) * 0.76, roofH, 4),
      roofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.y = h + roofH / 2 - 0.3;
    roof.castShadow = true;
    group.add(roof);

    // Trim stone base plinth + eaves cornice + brick chimney stack for architectural richness
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x6c675d, roughness: 0.92 });
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 1.8, d + 0.9), trimMat);
    plinth.position.y = 0.9;
    const eaves = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.65, 0.55, d + 0.65),
      new THREE.MeshStandardMaterial({ color: 0x4b3526, roughness: 0.88 })
    );
    eaves.position.y = h - 0.1;
    group.add(plinth, eaves);

    if (!isTower) {
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.6, 4.2, 1.6), trimMat);
      chimney.position.set(w * 0.24, h + roofH * 0.45, d * 0.18);
      group.add(chimney);
    } else {
      // Spire finial & clock face emblem on tall towers
      const spire = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.3, 4.2, 6),
        new THREE.MeshStandardMaterial({ color: 0xc99636, roughness: 0.38, metalness: 0.7 })
      );
      spire.position.y = h + roofH + 1.2;
      group.add(spire);
      const clockMat = new THREE.MeshBasicMaterial({ color: 0xf3efe6 });
      const clockFace = new THREE.Mesh(new THREE.CircleGeometry(2.1, 14), clockMat);
      clockFace.position.set(0, h - 5.2, d / 2 + 0.08);
      group.add(clockFace);
      const clockFaceBack = clockFace.clone();
      clockFaceBack.position.z = -(d / 2 + 0.08);
      clockFaceBack.rotation.y = Math.PI;
      group.add(clockFaceBack);
    }

    this.worldGroup.add(group);

    this.structures.push({
      id,
      mesh: group,
      x,
      z,
      halfW: w / 2,
      halfD: d / 2,
      height: h,
      hp: isTower ? 220 : 120,
      maxHp: isTower ? 220 : 120,
      destroyed: false,
      isTree: false,
      collapseAnim: 0,
      rubbleY: -h * 0.78,
    });

    // High corner & eaves grapple anchor points (placed outside walls, no buried peak point)
    const ay = Math.max(8, h * 0.88);
    const ox = w / 2 + 0.4;
    const oz = d / 2 + 0.4;
    this.anchors.push(
      { x: x - ox, y: ay, z: z - oz, structureId: id },
      { x: x + ox, y: ay, z: z - oz, structureId: id },
      { x: x - ox, y: ay, z: z + oz, structureId: id },
      { x: x + ox, y: ay, z: z + oz, structureId: id }
    );
  }

  private addGiantTree(
    id: string,
    x: number,
    z: number,
    radius: number,
    height: number,
    barkMat: THREE.Material,
    canopyMat: THREE.Material
  ) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.68, radius * 1.15, height, 8),
      barkMat
    );
    trunk.position.y = height / 2;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 3.1, 0), canopyMat);
    crown1.position.y = height * 0.9;
    crown1.scale.set(1.2, 0.72, 1.2);
    crown1.castShadow = true;
    group.add(crown1);

    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(radius * 2.2, 0), canopyMat);
    crown2.position.set(radius * 1.1, height * 1.02, -radius * 0.6);
    group.add(crown2);

    this.worldGroup.add(group);
    this.structures.push({
      id,
      mesh: group,
      x,
      z,
      halfW: radius,
      halfD: radius,
      height,
      hp: 99999,
      maxHp: 99999,
      destroyed: false,
      isTree: true,
      collapseAnim: 0,
      rubbleY: 0,
    });

    // Multiple vertical anchors for sweeping high-speed forest runs
    for (let hFrac of [0.35, 0.58, 0.78]) {
      const ay = height * hFrac;
      this.anchors.push(
        { x: x + radius, y: ay, z, structureId: id },
        { x: x - radius, y: ay, z, structureId: id },
        { x, y: ay, z: z + radius, structureId: id },
        { x, y: ay, z: z - radius, structureId: id }
      );
    }
  }

  private addSupplyDepot(x: number, z: number) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x3b4d3e, roughness: 0.78, metalness: 0.12 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.45, metalness: 0.55 });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.9, 2.2), crateMat);
    crate.position.y = 0.95;
    crate.castShadow = true;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(3.55, 0.3, 2.35), trimMat);
    strap.position.y = 1.15;
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 2.6, 6),
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    );
    beacon.position.y = 2.6;
    g.add(crate, strap, beacon);
    this.worldGroup.add(g);
    this.supplies.push({ mesh: g, x, z, cooldown: 0, flareTimer: Math.random() * 0.5 });
  }

  private spawnTitleShowcaseTitans() {
    this.spawnTitan('armored', -22, -25, 19);
    this.spawnTitan('pure', 28, -5, 12);
    this.spawnTitan('abnormal', -5, 18, 11);
  }

  private spawnWave(waveNum: number) {
    if (waveNum === 1) {
      this.spawnTitan('pure', -26, -24, 10);
      this.spawnTitan('pure', 28, -32, 11);
      this.spawnTitan('pure', 0, -58, 13);
      this.spawnTitan('abnormal', -52, 8, 9.5);
    } else if (waveNum === 2) {
      this.spawnTitan('pure', -40, -55, 12);
      this.spawnTitan('pure', 45, -45, 12.5);
      this.spawnTitan('abnormal', 0, -78, 11);
      this.spawnTitan('abnormal', 65, 12, 10);
      this.spawnTitan('pure', -64, 18, 11.5);
    } else {
      // Epic final wave boss!
      const bossKind: TitanKind = this.currentMapId === 'forest' ? 'colossal' : 'armored';
      const bossH = bossKind === 'colossal' ? 28 : 23;
      this.spawnTitan(bossKind, 0, -68, bossH);
      this.spawnTitan('abnormal', -42, -45, 11);
      this.spawnTitan('abnormal', 42, -45, 11);
      this.sound.playTitanRoar();
      this.showBanner(
        bossKind === 'colossal'
          ? 'Warning · Colossal Titan Sighted'
          : 'Warning · Armored Titan Breaching',
        3.5
      );
    }
  }

  private spawnSurvivalWave(waveNum: number) {
    const count = Math.min(25, 3 + waveNum * 2);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.35;
      const dist = 56 + Math.random() * 58;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist - 18;
      if (waveNum % 3 === 0 && i === 0) {
        const bossKind: TitanKind = waveNum % 6 === 0 ? 'colossal' : 'armored';
        this.spawnTitan(bossKind, x, z, bossKind === 'colossal' ? 27 : 22);
      } else {
        const isAb = Math.random() < Math.min(0.6, 0.2 + waveNum * 0.06);
        this.spawnTitan(isAb ? 'abnormal' : 'pure', x, z, isAb ? 10.5 + Math.random() * 2.5 : 10 + Math.random() * 4);
      }
    }
    if (waveNum % 3 === 0) {
      this.sound.playTitanRoar();
    }
  }

  private spawnCustomTitans(config: MatchConfig) {
    const count = Math.max(1, Math.min(25, Math.round(config.customTitans ?? 10)));
    const mix = config.customTitanMix ?? 'mixed';
    const includeBoss = Boolean(config.customIncludeBoss);

    for (let i = 0; i < count; i++) {
      const ring = Math.floor(i / 8);
      const ang = ((i % 8) / Math.min(8, count - ring * 8 || 1)) * Math.PI * 2 + ring * 0.45;
      const dist = 42 + ring * 26 + (i % 2) * 10;
      const x = Math.cos(ang) * dist;
      const z = Math.sin(ang) * dist - 14;

      let kind: TitanKind = 'pure';
      let height = 10 + Math.random() * 4;

      if (includeBoss && i === 0) {
        kind = 'armored';
        height = 22;
      } else if (includeBoss && i === 1 && count >= 6) {
        kind = 'colossal';
        height = 27;
      } else if (mix === 'abnormal') {
        kind = 'abnormal';
        height = 9.5 + Math.random() * 3.5;
      } else if (mix === 'bosses') {
        kind = i % 2 === 0 ? 'armored' : 'colossal';
        height = kind === 'colossal' ? 26 : 21;
      } else if (mix === 'mixed') {
        kind = i % 3 === 0 ? 'abnormal' : 'pure';
        height = kind === 'abnormal' ? 10 + Math.random() * 3 : 10.5 + Math.random() * 3.5;
      }

      this.spawnTitan(kind, x, z, height);
    }
    if (includeBoss || mix === 'bosses') {
      this.sound.playTitanRoar();
    }
  }

  private spawnTitan(kind: TitanKind, x: number, z: number, height: number): TitanEntity {
    const id = `titan-${this.nextTitanUid++}`;
    const rig = createTitanRig(kind, height);
    rig.root.position.set(x, 0, z);
    this.scene.add(rig.root);

    const shadow = this.makeShadowMesh(height * 0.36);
    shadow.position.set(x, 0.08, z);
    this.scene.add(shadow);

    const isBoss = kind === 'armored' || kind === 'colossal';
    const maxHp =
      kind === 'colossal'
        ? 1100
        : kind === 'armored'
          ? 850
          : kind === 'abnormal'
            ? 150
            : 100;
    const maxArmor = kind === 'armored' ? 420 : 0;

    const entity: TitanEntity = {
      id,
      kind,
      rig,
      shadow,
      height,
      x,
      y: 0,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: Math.atan2(x, z),
      hp: maxHp,
      maxHp,
      armor: maxArmor,
      maxArmor,
      alive: true,
      dyingTimer: 0,
      walkPhase: Math.random() * Math.PI * 2,
      speed: kind === 'abnormal' ? 14.5 : kind === 'armored' ? 11 : kind === 'colossal' ? 5.2 : 7.8,
      hitFlash: 0,
      attackCooldown: 1.5,
      windupTimer: 0,
      attackType: 'grab',
      crippleTimer: 0,
      targetX: x,
      targetZ: z,
      roarCooldown: isBoss ? 4 : 99,
      telegraphText: '',
      recoilTimer: 0,
      stompSign: 1,
      grabTargetId: null,
      grabTimer: 0,
      grabBiteDone: false,
      grabChompCount: 0,
    };
    this.titans.push(entity);
    return entity;
  }

  private spawnOtherScout(
    id: string,
    name: string,
    isBot: boolean,
    cloak: PlayerCustomization['cloak'],
    blade: PlayerCustomization['blade'],
    scarf: PlayerCustomization['scarf'],
    loadout: PlayerCustomization['loadout'],
    hairColor: string
  ): OtherScout {
    const rig = createScoutRig(cloak, blade, scarf, hairColor);
    const angle = Math.random() * Math.PI * 2;
    const x = Math.cos(angle) * 28;
    const z = this.matchConfig.mode === 'pvp' ? Math.sin(angle) * 48 : 60 + Math.sin(angle) * 14;
    rig.root.position.set(x, 12, z);
    this.scene.add(rig.root);

    const leftLine = this.makeCableLine(0xcbe0f2);
    const rightLine = this.makeCableLine(0xcbe0f2);
    this.scene.add(leftLine, rightLine);

    const scout: OtherScout = {
      id,
      name,
      isBot,
      rig,
      leftLine,
      rightLine,
      x,
      y: 12,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
      pitch: 0,
      hp: 100,
      maxHp: 100,
      kills: 0,
      deaths: 0,
      score: 0,
      alive: true,
      respawnTimer: 0,
      cloak,
      blade,
      scarf,
      loadout,
      leftHook: null,
      rightHook: null,
      slashTimer: 0,
      boostTimer: 0,
      attackCooldown: 0.8 + Math.random() * 0.8,
      aiPhase: Math.random() * 6,
      aiTargetId: null,
      aiState: 'approach',
      aiStateTimer: 0.5 + Math.random() * 1.2,
      gas: 100,
      spears: isBot ? 1 : LOADOUTS[loadout].maxSpears,
      spearCooldown: 8 + Math.random() * 5,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      visualYaw: 0,
      runCycle: Math.random() * 6,
      eaten: false,
      grabbedByTitanId: null,
      leftHookTimer: 0,
      rightHookTimer: 0,
      leftHookTitanId: null,
      rightHookTitanId: null,
      leftHookStructureId: null,
      rightHookStructureId: null,
      passTimer: 0,
      passDirX: 0,
      passDirY: 0.35,
      passDirZ: -1,
      spinRoll: 0,
      hookToggle: Math.random() < 0.5 ? -1 : 1,
    };
    this.others.set(id, scout);
    return scout;
  }

  private emitParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    colorHex: number,
    gravity = 0
  ) {
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x; p.y = y; p.z = z;
        p.vx = vx; p.vy = vy; p.vz = vz;
        p.size = size;
        p.life = life;
        p.maxLife = life;
        p.gravity = gravity;
        p.color.setHex(colorHex);
        return;
      }
    }
  }

  private burstParticles(
    x: number,
    y: number,
    z: number,
    count: number,
    speed: number,
    size: number,
    life: number,
    colorHex: number,
    gravity = -12
  ) {
    for (let i = 0; i < count; i++) {
      this.emitParticle(
        x + (Math.random() - 0.5) * 1.4,
        y + (Math.random() - 0.5) * 1.4,
        z + (Math.random() - 0.5) * 1.4,
        (Math.random() - 0.5) * speed,
        Math.random() * speed * 0.8 + 1.5,
        (Math.random() - 0.5) * speed,
        size * (0.7 + Math.random() * 0.6),
        life * (0.7 + Math.random() * 0.5),
        colorHex,
        gravity
      );
    }
  }

  private damageStructure(st: DestructibleStructure, amount: number, broadcast = true) {
    if (st.destroyed || st.isTree) return;
    st.hp = Math.max(0, st.hp - amount);
    this.burstParticles(st.x, st.height * 0.4, st.z, 8, 18, 0.9, 0.75, 0xcabca5, -22);
    if (st.hp <= 0) {
      this.destroyStructure(st, broadcast);
    } else if (broadcast && this.matchConfig.online) {
      this.net.sendBuildingDamage(st.id, false, st.hp);
    }
  }

  private destroyStructure(st: DestructibleStructure, broadcast = true) {
    if (st.destroyed || st.isTree) return;
    st.destroyed = true;
    st.collapseAnim = 0.01;
    this.buildingsDestroyed++;
    this.cameraShake = Math.max(this.cameraShake, 0.75);
    this.burstParticles(st.x, st.height * 0.5, st.z, 22, 26, 1.8, 1.35, 0xbab09d, -26);
    this.burstParticles(st.x, st.height * 0.28, st.z, 12, 16, 2.4, 1.4, 0xd9d2c5, 2.5);
    this.sound.playExplosion();
    // Release player hooks if attached to this collapsing structure
    if (this.localHookedLeft && !this.localLeftTitanId) {
      if (Math.abs(this.localLeftTarget.x - st.x) < st.halfW + 1.6 && Math.abs(this.localLeftTarget.z - st.z) < st.halfD + 1.6) {
        this.localHookedLeft = false;
      }
    }
    if (this.localHookedRight && !this.localRightTitanId) {
      if (Math.abs(this.localRightTarget.x - st.x) < st.halfW + 1.6 && Math.abs(this.localRightTarget.z - st.z) < st.halfD + 1.6) {
        this.localHookedRight = false;
      }
    }
    if (broadcast && this.matchConfig.online) {
      this.net.sendBuildingDamage(st.id, true, 0);
    }
  }

  private shatterBossArmor(boss: TitanEntity) {
    boss.rig.armorPlates.forEach((p) => {
      p.visible = false;
    });
    this.burstParticles(boss.x, boss.height * 0.6, boss.z, 28, 30, 1.7, 1.25, 0xede0c5, -22);
    this.cameraShake = 1.1;
    this.sound.playExplosion();
    this.showBanner('Boss Armor Shattered · Strike the Nape');
  }

  // Zero-GC ray-vs-AABB line-of-sight check so hooks never pierce through buildings/trees/rocks
  private hasLineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    ignoreStructureId: string | null = null
  ): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const segLen = Math.hypot(dx, dy, dz);
    if (segLen < 1.5) return true;

    for (let i = 0; i < this.structures.length; i++) {
      const st = this.structures[i];
      if (st.destroyed || st.id === ignoreStructureId) continue;

      const minX = st.x - st.halfW;
      const maxX = st.x + st.halfW;
      const minY = 0;
      const maxY = st.height;
      const minZ = st.z - st.halfD;
      const maxZ = st.z + st.halfD;

      let tMin = 0.04;
      let tMax = 0.96;

      if (Math.abs(dx) < 1e-5) {
        if (ax < minX || ax > maxX) continue;
      } else {
        let tx1 = (minX - ax) / dx;
        let tx2 = (maxX - ax) / dx;
        if (tx1 > tx2) { const tmp = tx1; tx1 = tx2; tx2 = tmp; }
        tMin = Math.max(tMin, tx1);
        tMax = Math.min(tMax, tx2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(dy) < 1e-5) {
        if (ay < minY || ay > maxY) continue;
      } else {
        let ty1 = (minY - ay) / dy;
        let ty2 = (maxY - ay) / dy;
        if (ty1 > ty2) { const tmp = ty1; ty1 = ty2; ty2 = tmp; }
        tMin = Math.max(tMin, ty1);
        tMax = Math.min(tMax, ty2);
        if (tMin > tMax) continue;
      }

      if (Math.abs(dz) < 1e-5) {
        if (az < minZ || az > maxZ) continue;
      } else {
        let tz1 = (minZ - az) / dz;
        let tz2 = (maxZ - az) / dz;
        if (tz1 > tz2) { const tmp = tz1; tz1 = tz2; tz2 = tmp; }
        tMin = Math.max(tMin, tz1);
        tMax = Math.min(tMax, tz2);
        if (tMin > tMax) continue;
      }

      return false; // blocked by an obstacle
    }
    return true;
  }

  private findBestAnchor(
    side: -1 | 1,
    excludePos: THREE.Vector3 | null = null
  ): { pos: THREE.Vector3; titanId: string | null } | null {
    this.camera.getWorldDirection(_forward);
    _right.crossVectors(_forward, _up).normalize();

    let bestScore = -Infinity;
    let bestPos: THREE.Vector3 | null = null;
    let bestTitanId: string | null = null;

    const maxTitanRange = 58;
    const maxStructureRange = 94;
    const eyeY = this.playerPos.y + 1.5;

    // 1. Titans: ONLY attach when close enough (<=58m) AND clear line of sight (no obstacle in the way)
    for (const t of this.titans) {
      if (!t.alive) continue;
      const shoulderX = t.x + Math.cos(t.yaw) * side * 2.2;
      const shoulderY = t.height * 0.8;
      const shoulderZ = t.z - Math.sin(t.yaw) * side * 2.2;
      _v1.set(shoulderX - this.playerPos.x, shoulderY - eyeY, shoulderZ - this.playerPos.z);
      const dist = _v1.length();
      if (dist > maxTitanRange || dist < 5) continue;
      _v2.copy(_v1).divideScalar(dist);
      const dirDot = _v2.dot(_forward);
      if (dirDot < 0.46) continue;
      if (!this.hasLineOfSight(this.playerPos.x, eyeY, this.playerPos.z, shoulderX, shoulderY, shoulderZ, null)) {
        continue;
      }
      const score = dirDot * 105 - dist * 0.34 + 28;
      if (score > bestScore) {
        bestScore = score;
        bestPos = new THREE.Vector3(shoulderX, shoulderY, shoulderZ);
        bestTitanId = t.id;
      }
    }

    // 2. Intact Building / Tree / Wall / Rock anchors with clear line of sight
    for (let i = 0; i < this.anchors.length; i++) {
      const a = this.anchors[i];
      if (a.structureId) {
        const st = this.structures.find((s) => s.id === a.structureId);
        if (st && st.destroyed) continue;
      }
      if (a.y < 3) continue; // never hook floor-level points
      if (excludePos && Math.hypot(a.x - excludePos.x, a.z - excludePos.z) < 4 && Math.abs(a.y - excludePos.y) < 4) {
        continue;
      }
      _v1.set(a.x - this.playerPos.x, a.y - eyeY, a.z - this.playerPos.z);
      const dist = _v1.length();
      if (dist > maxStructureRange || dist < 6) continue;
      _v2.copy(_v1).divideScalar(dist);
      const dirDot = _v2.dot(_forward);
      if (dirDot < 0.38) continue;
      if (!this.hasLineOfSight(this.playerPos.x, eyeY, this.playerPos.z, a.x, a.y, a.z, a.structureId)) {
        continue;
      }
      const lateral = _v2.dot(_right) * side;
      const sideBonus = lateral > -0.1 ? lateral * 26 : -22;
      const heightBonus = a.y > this.playerPos.y + 3 ? 12 : a.y < this.playerPos.y - 4 ? -10 : 0;
      const score = dirDot * 80 + sideBonus + heightBonus - dist * 0.22;
      if (score > bestScore) {
        bestScore = score;
        bestPos = new THREE.Vector3(a.x, a.y, a.z);
        bestTitanId = null;
      }
    }

    return bestPos ? { pos: bestPos, titanId: bestTitanId } : null;
  }

  private fireSingleHook(side: -1 | 1, excludePos: THREE.Vector3 | null = null) {
    const found = this.findBestAnchor(side, excludePos);
    if (!found) return;
    this.sound.playHook();
    if (side === -1) {
      this.localHookedLeft = true;
      this.localLeftTarget.copy(found.pos);
      this.localLeftTitanId = found.titanId;
    } else {
      this.localHookedRight = true;
      this.localRightTarget.copy(found.pos);
      this.localRightTitanId = found.titanId;
    }
    // Instant crisp takeoff lift when hooking near the ground so player never drags along the street
    if (this.playerOnGround || this.playerPos.y < 3.5) {
      this.playerVel.y = Math.max(this.playerVel.y, 14.5);
      this.playerOnGround = false;
      this.playerSquash = 0.14;
    }
    this.burstParticles(found.pos.x, found.pos.y, found.pos.z, 4, 8, 0.35, 0.3, 0xffd27a, -10);
  }

  private fireDualHooks() {
    this.fireSingleHook(-1);
    this.fireSingleHook(1, this.localHookedLeft ? this.localLeftTarget : null);
  }

  private releaseHooks() {
    this.localHookedLeft = false;
    this.localHookedRight = false;
    this.localLeftTitanId = null;
    this.localRightTitanId = null;
    this.localLeftLine.visible = false;
    this.localRightLine.visible = false;
  }

  private getTitanNapeWorldPos(t: TitanEntity, out: THREE.Vector3) {
    // Nape sits at local (0, 7.95*s, +1.05*s) rotated by yaw
    const s = t.height / 10;
    out.set(
      t.x + Math.sin(t.yaw) * 1.1 * s,
      t.y + 7.95 * s,
      t.z + Math.cos(t.yaw) * 1.1 * s
    );
  }

  private performSlash() {
    const spec = LOADOUTS[this.customization.loadout];
    this.slashCooldown = 0.34;
    this.slashAnimTimer = 0.24;
    this.slashSide = -this.slashSide;

    if (this.blade <= 0 && this.bladeStocks > 0) {
      this.bladeStocks--;
      this.blade = this.maxBlade;
    }
    const bladeFactor = this.blade > 0 ? 1 : 0.45;
    this.blade = Math.max(0, this.blade - 14);

    // Lunge slightly forward along camera look
    this.camera.getWorldDirection(_forward);
    this.playerVel.addScaledVector(_forward, 19);

    let hitSomething = false;
    let critHit = false;
    const speedBonus = 1 + Math.min(0.85, this.playerVel.length() / 70);
    const baseDmg = spec.slashDamage * speedBonus * bladeFactor;

    // Check Titan hits
    for (const t of this.titans) {
      if (!t.alive) continue;
      this.getTitanNapeWorldPos(t, _v1);
      const napeDist = this.playerPos.distanceTo(_v1);
      if (napeDist <= spec.slashRange + t.height * 0.22) {
        hitSomething = true;
        critHit = true;
        const dmg = t.armor > 0 ? baseDmg * 0.55 : baseDmg * 1.6;
        if (t.armor > 0 && t.kind === 'armored') {
          t.armor = Math.max(0, t.armor - dmg * 0.45);
          this.bossDamageDealt += dmg * 0.45;
          if (this.matchConfig.online) this.net.sendBossDamage(dmg * 0.45, true);
          if (t.armor === 0) this.shatterBossArmor(t);
        } else {
          t.hp -= dmg;
          t.hitFlash = 0.16;
          t.recoilTimer = 0.28;
          if (t.kind === 'armored' || t.kind === 'colossal') {
            this.bossDamageDealt += dmg;
            if (this.matchConfig.online) this.net.sendBossDamage(dmg, false);
          }
          if (t.hp <= 0) {
            this.killTitan(t, true, true);
          }
        }
        this.burstParticles(_v1.x, _v1.y, _v1.z, 18, 22, 0.72, 0.55, 0xc82424, -18);
        this.burstParticles(_v1.x, _v1.y, _v1.z, 10, 12, 1.35, 0.9, 0xeae5db, 3.5);
        this.hitstopTimer = 0.055;
        this.cameraShake = 0.65;
        break;
      }

      // Leg / ankle cripple slice
      const legDist = _v2.set(t.x, t.y + t.height * 0.25, t.z).distanceTo(this.playerPos);
      if (legDist <= spec.slashRange + t.height * 0.18) {
        hitSomething = true;
        t.crippleTimer = 3.2;
        t.hp -= baseDmg * 0.22;
        t.hitFlash = 0.14;
        t.recoilTimer = 0.22;
        this.burstParticles(t.x, 3, t.z, 10, 14, 0.6, 0.45, 0xaa2222, -16);
        break;
      }
    }

    // Check PvP scout slashes
    if (this.matchConfig.mode === 'pvp') {
      for (const other of this.others.values()) {
        if (!other.alive) continue;
        const d = _v1.set(other.x, other.y + 1.2, other.z).distanceTo(this.playerPos);
        if (d <= spec.slashRange + 1.5) {
          hitSomething = true;
          critHit = true;
          const dmg = 38 + Math.min(28, this.playerVel.length() * 0.45);
          other.hp -= dmg;
          this.burstParticles(other.x, other.y + 1.2, other.z, 12, 18, 0.45, 0.4, 0xffd27a, -12);
          if (this.matchConfig.online && !other.isBot) {
            this.net.sendPvpHit(other.id, dmg);
          } else if (other.hp <= 0) {
            other.alive = false;
            other.deaths++;
            other.respawnTimer = 3.5;
            this.kills++;
            this.score += 350;
            this.showBanner(`Eliminated ${other.name}`);
            this.checkMatchEnd();
          }
          this.hitstopTimer = 0.04;
          this.cameraShake = 0.45;
          break;
        }
      }
    }

    this.sound.playSlash(critHit);
    if (hitSomething) {
      this.hitMarkerSeq++;
      this.hitMarkerCrit = critHit;
    }
  }

  private launchSpear(ownerId: string, origin: THREE.Vector3, dir: THREE.Vector3, speed = 118): boolean {
    const slot = this.spears.find((s) => !s.active);
    if (!slot) return false;
    slot.active = true;
    slot.life = 2.6;
    slot.ownerId = ownerId;
    slot.pos.copy(origin);
    slot.vel.copy(dir).normalize().multiplyScalar(speed);
    slot.mesh.position.copy(slot.pos);
    slot.mesh.lookAt(_v1.copy(slot.pos).add(slot.vel));
    slot.mesh.visible = true;
    if (ownerId === 'local') {
      this.sound.playHook();
    }
    this.burstParticles(slot.pos.x, slot.pos.y, slot.pos.z, 6, 8, 0.55, 0.35, 0xe8e2d8, 1);
    return true;
  }

  private fireThunderSpear() {
    if (this.spearsCount <= 0 || this.spearCooldown > 0) return;
    const spec = LOADOUTS[this.customization.loadout];
    this.camera.getWorldDirection(_forward);
    _v3.copy(this.playerPos).addScaledVector(_forward, 2.2);
    _v3.y += 0.9;
    if (!this.launchSpear('local', _v3, _forward, 118)) return;
    this.spearsCount--;
    this.spearCooldown = spec.spearCooldown;
  }

  private detonateSpear(pos: THREE.Vector3, ownerId: string) {
    const byLocal = ownerId === 'local';
    const ownerBot = byLocal ? undefined : this.others.get(ownerId);
    const playerDist = pos.distanceTo(this.playerPos);

    if (byLocal || playerDist < 65) {
      this.sound.playExplosion();
      this.cameraShake = Math.max(
        this.cameraShake,
        byLocal ? 0.95 : Math.max(0.15, 0.65 * (1 - playerDist / 65))
      );
    }
    this.burstParticles(pos.x, pos.y, pos.z, 26, 30, 1.45, 0.85, 0xff9b38, -8);
    this.burstParticles(pos.x, pos.y, pos.z, 16, 16, 2.1, 1.2, 0xd8d3c9, 3.5);

    // Damage destructible buildings inside blast radius
    for (const st of this.structures) {
      if (st.destroyed || st.isTree) continue;
      const dist = Math.hypot(st.x - pos.x, st.z - pos.z);
      if (dist < Math.max(st.halfW, st.halfD) + 14) {
        this.damageStructure(st, 95, byLocal);
      }
    }

    // Damage Titans & shatter Armored Boss plates with proper attacker attribution
    for (const t of this.titans) {
      if (!t.alive) continue;
      const dist = _v1.set(t.x, t.height * 0.65, t.z).distanceTo(pos);
      if (dist < t.height * 0.72 + 12) {
        if (t.armor > 0) {
          const armorDmg = byLocal ? 210 : 55;
          t.armor = Math.max(0, t.armor - armorDmg);
          if (byLocal) {
            this.bossDamageDealt += armorDmg;
            if (this.matchConfig.online) this.net.sendBossDamage(armorDmg, true);
          } else if (ownerBot) {
            ownerBot.score += 60;
          }
          if (t.armor === 0) this.shatterBossArmor(t);
        } else {
          const dmg = byLocal ? 260 : 65;
          t.hp -= dmg;
          t.hitFlash = 0.22;
          t.recoilTimer = 0.36;
          if (t.kind === 'armored' || t.kind === 'colossal') {
            if (byLocal) {
              this.bossDamageDealt += dmg;
              if (this.matchConfig.online) this.net.sendBossDamage(dmg, false);
            } else if (ownerBot) {
              ownerBot.score += 60;
            }
          }
          if (t.hp <= 0) {
            if (!byLocal && ownerBot) {
              ownerBot.kills++;
              ownerBot.score += t.kind === 'colossal' ? 800 : t.kind === 'armored' ? 600 : 180;
            }
            this.killTitan(t, byLocal, byLocal);
          }
        }
        if (byLocal) {
          this.hitMarkerSeq++;
          this.hitMarkerCrit = true;
        }
      }
    }

    // PvP blast (damages player if shot by bot, and other scouts except owner)
    if (this.matchConfig.mode === 'pvp') {
      if (!byLocal && this.playerPos.distanceTo(pos) < 12) {
        this.damagePlayer(32);
        if (this.hp <= 0 && ownerBot) {
          ownerBot.kills++;
          ownerBot.score += 350;
          this.checkMatchEnd();
        }
      }
      for (const other of this.others.values()) {
        if (!other.alive || other.id === ownerId) continue;
        if (_v1.set(other.x, other.y, other.z).distanceTo(pos) < 13) {
          other.hp -= byLocal ? 60 : 42;
          if (byLocal && this.matchConfig.online && !other.isBot) {
            this.net.sendPvpHit(other.id, 60);
          } else if (other.hp <= 0) {
            other.alive = false;
            other.deaths++;
            other.respawnTimer = 3.5;
            if (byLocal) {
              this.kills++;
              this.score += 350;
              this.showBanner(`Eliminated ${other.name}`);
            } else if (ownerBot) {
              ownerBot.kills++;
              ownerBot.score += 300;
            }
            this.checkMatchEnd();
          }
        }
      }
    }
  }

  private killTitan(t: TitanEntity, byLocal: boolean, broadcast: boolean) {
    if (!t.alive) return;
    t.alive = false;
    t.dyingTimer = 2.9;
    this.burstParticles(t.x, t.height * 0.72, t.z, 28, 19, 2.3, 1.5, 0xf2ede4, 4);

    // Rescue any scout currently trapped in this Titan's hand before the bite!
    if (t.grabTargetId && !t.grabBiteDone) {
      if (t.grabTargetId === 'local') {
        this.playerGrabbedByTitanId = null;
        this.playerInvuln = 1.6;
        this.playerVel.set(0, 18, 0);
        this.showBanner('RESCUED · Titan Slain!', 2.2);
      } else {
        const mate = this.others.get(t.grabTargetId);
        if (mate) {
          mate.grabbedByTitanId = null;
          mate.vy = 16;
          this.showBanner(`Saved ${mate.name}!`, 2.0);
        }
      }
      t.grabTargetId = null;
    }

    if (byLocal) {
      this.kills++;
      this.combo++;
      this.comboTimer = 8.5;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
      const basePts =
        t.kind === 'colossal' ? 2500 : t.kind === 'armored' ? 1800 : t.kind === 'abnormal' ? 400 : 250;
      const gain = Math.round(basePts * (1 + (this.combo - 1) * 0.25));
      this.score += gain;
      this.showBanner(
        t.kind === 'colossal' || t.kind === 'armored'
          ? `Boss Slain +${gain}`
          : this.combo > 1
            ? `${this.combo}× Nape Kill +${gain}`
            : `Titan Slain +${gain}`,
        2.0
      );
      if (broadcast && this.matchConfig.online) {
        this.net.sendTitanKill(t.id);
      }
    }

    // Check wave progression
    if (this.mode === 'playing') {
      const remaining = this.titans.filter((x) => x.alive).length;
      if (remaining === 0) {
        if (this.endlessActive || this.matchConfig.mode === 'survival') {
          this.wave++;
          this.respawnEatenScoutsNextRound();
          if (!this.spectating) {
            this.hp = Math.min(this.maxHp, this.hp + 25);
            this.gas = this.maxGas;
            this.spearsCount = Math.min(this.maxSpears, this.spearsCount + 2);
          }
          this.spawnSurvivalWave(this.wave);
          this.showBanner(`Endless Wave ${this.wave} · Squad Respawned`, 2.8);
        } else if ((this.matchConfig.mode === 'coop' || this.matchConfig.mode === 'defense') && this.wave < this.maxWaves) {
          this.wave++;
          this.respawnEatenScoutsNextRound();
          this.spawnWave(this.wave);
          this.showBanner(`Wave ${this.wave} · Squad Respawned`, 2.8);
        } else if (
          this.matchConfig.mode === 'coop' ||
          this.matchConfig.mode === 'boss' ||
          this.matchConfig.mode === 'defense' ||
          this.matchConfig.mode === 'custom'
        ) {
          if (this.spectating) {
            // Keep battles rolling endlessly when spectating!
            this.endlessActive = true;
            this.wave++;
            this.maxWaves = 999;
            this.respawnEatenScoutsNextRound();
            this.spawnSurvivalWave(Math.max(2, this.wave));
            this.showBanner(`Spectator · Wave ${this.wave}`, 2.6);
          } else {
            this.finishMatch(true);
          }
        }
      }
    }
  }

  private respawnEatenScoutsNextRound() {
    if (this.playerEaten) {
      this.playerEaten = false;
      this.playerGrabbedByTitanId = null;
      this.respawnTimer = 0;
      this.hp = this.maxHp;
      this.gas = this.maxGas;
      this.blade = this.maxBlade;
      this.spearsCount = this.maxSpears;
      this.playerPos.set((Math.random() - 0.5) * 40, 18, 68);
      this.playerVel.set(0, 0, 0);
      this.playerInvuln = 2.0;
      this.localRig.root.visible = true;
    }
    for (const o of this.others.values()) {
      if (o.eaten || !o.alive) {
        o.eaten = false;
        o.grabbedByTitanId = null;
        o.alive = true;
        o.respawnTimer = 0;
        o.hp = o.maxHp;
        o.gas = 100;
        o.x = (Math.random() - 0.5) * 65;
        o.y = 18;
        o.z = 58 + (Math.random() - 0.5) * 18;
        o.vx = 0;
        o.vy = 0;
        o.vz = 0;
        o.aiState = 'approach';
        o.rig.root.visible = true;
      }
    }
  }

  private tryStartTitanGrab(t: TitanEntity, targetId: 'local' | string) {
    if (t.grabTargetId || !t.alive || t.crippleTimer > 0) return false;
    if (targetId === 'local') {
      if (this.spectating || this.playerGrabbedByTitanId || this.playerEaten || this.respawnTimer > 0) return false;
      const hpRatio = this.hp / Math.max(1, this.maxHp);
      // 30% base grab chance on Titan hit; surges to 97% when scout HP is below 10%!
      const grabChance = hpRatio < 0.1 ? 0.97 : 0.3;
      if (Math.random() >= grabChance) return false;
      this.playerGrabbedByTitanId = t.id;
      this.playerStrugglePhase = 0;
      this.releaseHooks();
      t.grabTargetId = 'local';
      t.grabTimer = 0;
      t.grabBiteDone = false;
      t.grabChompCount = 0;
      this.cameraShake = 1.0;
      this.sound.playTitanRoar();
      this.showBanner('GRABBED BY TITAN!', 2.4);
      return true;
    } else {
      const o = this.others.get(targetId);
      if (!o || !o.alive || !o.isBot || o.grabbedByTitanId || o.eaten) return false;
      const hpRatio = o.hp / Math.max(1, o.maxHp);
      const grabChance = hpRatio < 0.1 ? 0.97 : 0.3;
      if (Math.random() >= grabChance) return false;
      o.grabbedByTitanId = t.id;
      o.leftHook = null;
      o.rightHook = null;
      t.grabTargetId = o.id;
      t.grabTimer = 0;
      t.grabBiteDone = false;
      t.grabChompCount = 0;
      this.sound.playTitanRoar();
      this.showBanner(`${o.name} was grabbed! Save them!`, 2.6);
      return true;
    }
  }

  private damagePlayer(amount: number) {
    if (this.spectating || this.playerInvuln > 0 || this.respawnTimer > 0) return;
    this.hp = Math.max(0, this.hp - amount);
    this.playerInvuln = 0.7;
    this.damageSeq++;
    this.cameraShake = Math.max(this.cameraShake, 0.85);
    this.sound.playHitPlayer();

    if (this.hp <= 0) {
      this.deaths++;
      this.releaseHooks();
      if (this.matchConfig.mode === 'pvp') {
        this.respawnTimer = 3.2;
        this.showBanner('Down · Respawning');
      } else {
        this.finishMatch(false);
      }
    }
  }

  private checkMatchEnd() {
    if (this.mode !== 'playing') return;
    if (this.matchConfig.mode === 'pvp') {
      if (this.kills >= this.matchConfig.targetKills) {
        this.finishMatch(true);
        return;
      }
      for (const o of this.others.values()) {
        if (o.kills >= this.matchConfig.targetKills) {
          this.finishMatch(false);
          return;
        }
      }
    }
  }

  private finishMatch(victory: boolean) {
    if (this.mode === 'ended') return;
    this.mode = 'ended';
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    this.releaseHooks();
    this.sound.updateAmbience(0, 0);

    const standings = [
      { id: 'local', score: this.score, kills: this.kills },
      ...Array.from(this.others.values()).map((o) => ({ id: o.id, score: o.score, kills: o.kills })),
    ].sort((a, b) => b.kills - a.kills || b.score - a.score);
    const placement = standings.findIndex((s) => s.id === 'local') + 1;

    const canContinueEndless =
      victory &&
      !this.endlessActive &&
      (this.matchConfig.mode === 'coop' ||
        this.matchConfig.mode === 'defense' ||
        this.matchConfig.mode === 'boss' ||
        this.matchConfig.mode === 'custom');

    this.callbacks.onMatchEnd({
      victory,
      mode: this.matchConfig.mode,
      mapId: this.matchConfig.mapId,
      weather: this.matchConfig.weather,
      score: Math.round(this.score + (victory ? 500 : 0)),
      kills: this.kills,
      deaths: this.deaths,
      bossDamage: Math.round(this.bossDamageDealt),
      maxSpeedKmh: Math.round(this.maxSpeedKmh),
      elapsedTime: Math.round(this.elapsedTime * 10) / 10,
      buildingsDestroyed: this.buildingsDestroyed,
      bestCombo: this.bestCombo,
      placement,
      syncedToGlobal: false,
      canContinueEndless,
    });
  }

  private bindEvents() {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onOrientationChange);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    dom.addEventListener('contextmenu', this.onContextMenu);
  }

  private onOrientationChange = () => {
    window.setTimeout(() => this.onResize(), 120);
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.applyQualitySettings();
  };

  private onKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (code === 'Escape' && (this.mode === 'playing' || this.mode === 'paused')) {
      this.callbacks.onPauseRequest();
      return;
    }

    if (this.mode !== 'playing') return;
    this.sound.unlock();

    if (this.spectating) {
      if (!this.heldKeys.has(code)) {
        if (code === 'KeyV' || code === 'Tab') {
          e.preventDefault();
          this.cycleSpectateTarget(1);
        }
      }
      this.heldKeys.add(code);
      return;
    }

    if (!this.heldKeys.has(code) && !this.playerGrabbedByTitanId && !this.playerEaten && this.respawnTimer <= 0) {
      if (code === 'KeyQ') this.fireSingleHook(-1);
      if (code === 'KeyE') this.fireSingleHook(1);
      if (code === 'ShiftLeft' || code === 'ShiftRight') this.fireDualHooks();
      if (code === 'KeyF') this.triggerSlash();
      if (code === 'KeyR') this.triggerSpear();
      if (code === 'Space') this.jumpBufferTimer = 0.14;
    }
    this.heldKeys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const code = e.code;
    this.heldKeys.delete(code);
    if (code === 'KeyQ') {
      this.localHookedLeft = false;
      this.localLeftLine.visible = false;
    }
    if (code === 'KeyE') {
      this.localHookedRight = false;
      this.localRightLine.visible = false;
    }
    if (code === 'ShiftLeft' || code === 'ShiftRight') {
      this.releaseHooks();
    }
  };

  private onBlur = () => {
    this.heldKeys.clear();
    this.rightMouseHeld = false;
    this.touch.hookHeld = false;
    this.touch.boostHeld = false;
    this.touch.upHeld = false;
    this.touch.downHeld = false;
    this.touch.moveX = 0;
    this.touch.moveY = 0;
    this.isDraggingLook = false;
    this.previewDragging = false;
    this.lookPointerId = null;
    this.releaseHooks();
  };

  private onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent) => {
    this.sound.unlock();
    if (this.mode === 'preview') {
      this.previewDragging = true;
      this.lookPointerId = e.pointerId;
      this.lastPointerX = e.clientX;
      return;
    }
    if (this.mode !== 'playing') return;
    if (e.button === 2) {
      if (this.spectating || this.playerGrabbedByTitanId || this.playerEaten || this.respawnTimer > 0) return;
      this.rightMouseHeld = true;
      this.fireDualHooks();
      return;
    }
    // Track a dedicated pointerId so multi-touch joystick/buttons never whip camera
    if (this.lookPointerId !== null) return;
    this.lookPointerId = e.pointerId;
    this.isDraggingLook = true;
    this.pointerDownTime = performance.now();
    this.pointerDownX = e.clientX;
    this.pointerDownY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.mode === 'preview' && this.previewDragging && e.pointerId === this.lookPointerId) {
      const dx = e.clientX - this.lastPointerX;
      this.previewYaw += dx * 0.012;
      this.lastPointerX = e.clientX;
      return;
    }
    if (this.mode !== 'playing') return;
    if (this.lookPointerId !== e.pointerId) return;
    if (!this.isDraggingLook && !this.rightMouseHeld) return;

    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    const sens = (e.pointerType === 'touch' ? 0.0052 : 0.0042) * this.settings.sensitivity;
    this.playerYaw -= dx * sens;
    const ySign = this.settings.invertY ? -1 : 1;
    this.playerPitch = THREE.MathUtils.clamp(this.playerPitch - dy * sens * ySign, -0.95, 0.95);
  };

  private onPointerUp = (e: PointerEvent) => {
    if (e.button === 2 && this.rightMouseHeld) {
      this.rightMouseHeld = false;
      this.releaseHooks();
      return;
    }
    if (e.pointerId === this.lookPointerId) {
      // Desktop quick click slashes without accidentally slashing when dragging to look
      if (
        this.mode === 'playing' &&
        !this.spectating &&
        e.pointerType === 'mouse' &&
        e.button === 0 &&
        !e.altKey
      ) {
        const dtMs = performance.now() - this.pointerDownTime;
        const moveDist = Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY);
        if (dtMs < 240 && moveDist < 8) {
          this.triggerSlash();
        }
      }
      this.isDraggingLook = false;
      this.previewDragging = false;
      this.lookPointerId = null;
    }
  };

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.updateWeather(dt);
    this.updateParticles(dt);

    if (this.mode === 'title') {
      this.updateTitleDiorama(dt);
    } else if (this.mode === 'preview') {
      this.updatePreviewDiorama(dt);
    } else if (this.mode === 'playing') {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.updatePlaying(dt);
      }
    }

    this.renderer.render(this.scene, this.camera);
    if (!this.readyEmitted) {
      this.readyEmitted = true;
      this.callbacks.onReady?.();
    }
    this.scheduleNextFrame();
  };

  private updateTitleDiorama(dt: number) {
    this.titleFlyAngle += dt * 0.14;
    const camR = 78;
    this.camera.position.set(
      Math.cos(this.titleFlyAngle) * camR,
      36 + Math.sin(this.titleFlyAngle * 1.7) * 8,
      Math.sin(this.titleFlyAngle) * camR
    );
    this.camera.lookAt(0, 14, 0);

    // Animate local scout sweeping dramatically through the town with billowing cloak behind (+Z)
    const sa = this.titleFlyAngle * 2.4;
    this.localRig.root.position.set(Math.sin(sa) * 34, 24 + Math.cos(sa * 2) * 6, Math.cos(sa) * 28);
    this.localRig.root.rotation.set(0, -sa - Math.PI / 2, -0.22);
    this.localRig.body.rotation.set(-0.55, 0, 0);
    this.localRig.leftLeg.rotation.x = 0.42;
    this.localRig.rightLeg.rotation.x = 0.65;
    this.localRig.leftArm.rotation.x = -0.65;
    this.localRig.rightArm.rotation.x = -0.65;
    // NEGATIVE rotation.x streams hanging cloth outward behind the scout (+Z)!
    this.localRig.cape.rotation.x = -0.78 - Math.sin(sa * 6) * 0.16;
    this.localRig.capeLeft.rotation.x = -0.06 - Math.sin(sa * 7 + 0.8) * 0.1;
    this.localRig.capeRight.rotation.x = -0.06 - Math.cos(sa * 7 + 0.3) * 0.1;
    this.localRig.scarfTail.rotation.x = -0.82 - Math.sin(sa * 7.5 + 0.6) * 0.2;
    this.localRig.scarfTip.rotation.x = -0.28 - Math.cos(sa * 8.2) * 0.22;
    this.localRig.scarfTail.rotation.z = Math.cos(sa * 4.5) * 0.16;
    this.localShadow.position.set(this.localRig.root.position.x, 0.08, this.localRig.root.position.z);

    // Animate patrolling titans with living sway, forearm swing, jaw roar & head bob
    for (const t of this.titans) {
      const s = t.height / 10;
      t.walkPhase += dt * (t.kind === 'abnormal' ? 3.8 : 2.1);
      t.yaw += dt * 0.18;
      t.rig.leftLeg.rotation.x = Math.sin(t.walkPhase) * 0.35;
      t.rig.rightLeg.rotation.x = -Math.sin(t.walkPhase) * 0.35;
      t.rig.leftArm.rotation.x = -Math.sin(t.walkPhase) * (t.kind === 'abnormal' ? 0.55 : 0.25);
      t.rig.rightArm.rotation.x = Math.sin(t.walkPhase) * (t.kind === 'abnormal' ? 0.55 : 0.25);
      t.rig.leftForearm.rotation.x = -0.28 - Math.max(0, Math.sin(t.walkPhase)) * 0.24;
      t.rig.rightForearm.rotation.x = -0.28 - Math.max(0, -Math.sin(t.walkPhase)) * 0.24;
      t.rig.body.position.y = Math.abs(Math.sin(t.walkPhase)) * 0.28 * s;
      t.rig.body.rotation.z = Math.sin(t.walkPhase) * 0.06;
      t.rig.body.rotation.x = t.kind === 'abnormal' ? -0.22 : -0.05;
      t.rig.head.rotation.z = Math.sin(t.walkPhase * 0.7) * 0.08;
      t.rig.jaw.rotation.x = 0.18 + Math.max(0, Math.sin(t.walkPhase * 0.6)) * 0.38;
      t.rig.root.rotation.y = t.yaw;
    }

    // Subtle sun tracking
    this.sunLight.position.set(75, 115, 65);
    this.sunLight.target.position.set(0, 0, 0);
  }

  private updatePreviewDiorama(dt: number) {
    if (!this.previewDragging) {
      this.previewYaw += dt * 0.36;
    }
    const t = performance.now() * 0.0025;
    const target = this.localRig.root.position;
    this.localRig.root.rotation.set(0, this.previewYaw, 0);
    this.localRig.body.rotation.set(0, 0, 0);
    this.localRig.body.position.y = Math.sin(t * 1.1) * 0.035;
    this.localRig.leftLeg.rotation.x = Math.sin(this.previewYaw * 0.5) * 0.04;
    this.localRig.rightLeg.rotation.x = -Math.sin(this.previewYaw * 0.5) * 0.04;
    this.localRig.leftArm.rotation.x = -0.32 + Math.sin(t * 1.1) * 0.05;
    this.localRig.rightArm.rotation.x = -0.32 - Math.sin(t * 1.1) * 0.05;
    // NEGATIVE rotation.x drapes the cloak & scarf cleanly outward BEHIND the scout (+Z)!
    this.localRig.cape.rotation.x = Math.min(-0.18, -0.26 - Math.sin(t) * 0.06);
    this.localRig.capeLeft.rotation.x = -0.04 - Math.sin(t * 1.3 + 0.5) * 0.04;
    this.localRig.capeRight.rotation.x = -0.04 - Math.cos(t * 1.2) * 0.04;
    this.localRig.scarfTail.rotation.x = Math.min(-0.24, -0.34 - Math.sin(t * 1.6) * 0.08);
    this.localRig.scarfTip.rotation.x = -0.18 - Math.cos(t * 1.9) * 0.1;
    this.localRig.scarfTail.rotation.z = Math.cos(t * 1.3) * 0.08;
    // Camera sits at -Z looking toward +Z, so camera-right is -X; shift camera +X so the Scout stands cleanly in the open right side clear of the Customize modal
    this.camera.position.set(target.x + 1.5, target.y + 1.72, target.z - 5.1);
    this.camera.lookAt(target.x + 1.35, target.y + 1.15, target.z);
  }

  private updatePlaying(dt: number) {
    this.elapsedTime += dt;
    if (this.eventBannerTimer > 0) {
      this.eventBannerTimer -= dt;
      if (this.eventBannerTimer <= 0) this.eventBanner = '';
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    if (this.spearCooldown > 0) this.spearCooldown -= dt;
    if (this.slashCooldown > 0) this.slashCooldown -= dt;
    if (this.playerInvuln > 0) this.playerInvuln -= dt;
    if (this.cameraShake > 0) this.cameraShake = Math.max(0, this.cameraShake - dt * 2.8);

    // Match timer limit (skip defeat when spectating)
    if (!this.spectating && this.elapsedTime >= this.matchTimeLimit) {
      if (this.matchConfig.mode === 'pvp') {
        const bestOther = Math.max(0, ...Array.from(this.others.values()).map((o) => o.kills));
        this.finishMatch(this.kills >= bestOther);
      } else {
        this.finishMatch(false);
      }
      return;
    }

    // Update destructible collapse animations
    for (const st of this.structures) {
      if (st.destroyed && !st.isTree && st.collapseAnim < 1) {
        st.collapseAnim = Math.min(1, st.collapseAnim + dt * 1.45);
        st.mesh.position.y = THREE.MathUtils.lerp(0, st.rubbleY, st.collapseAnim);
        st.mesh.rotation.z = st.collapseAnim * 0.24;
        st.mesh.rotation.x = st.collapseAnim * 0.14;
      }
    }

    // Player physics & ODM gear (handle spectator, grabbed struggle & eaten spectator cleanly)
    if (this.spectating) {
      this.updateSpectatorCamera(dt);
    } else if (this.playerEaten) {
      this.localRig.root.visible = false;
      this.localLeftLine.visible = false;
      this.localRightLine.visible = false;
      this.localShadow.visible = false;
      // Follow a surviving squadmate while awaiting next-round respawn
      const survivor = Array.from(this.others.values()).find((o) => o.alive && !o.eaten);
      if (survivor) {
        _v4.set(survivor.x + Math.sin(this.elapsedTime * 0.5) * 14, survivor.y + 8, survivor.z + Math.cos(this.elapsedTime * 0.5) * 14);
        this.camera.position.lerp(_v4, 1 - Math.exp(-3.5 * dt));
        this.camera.lookAt(survivor.x, survivor.y + 1.5, survivor.z);
      } else {
        this.finishMatch(false);
        return;
      }
    } else if (this.playerGrabbedByTitanId) {
      this.localRig.root.visible = true;
      this.localLeftLine.visible = false;
      this.localRightLine.visible = false;
      this.localShadow.visible = false;
      this.playerStrugglePhase += dt * 16;
      // Flailing terror animation while held in Titan's hand
      this.localRig.leftArm.rotation.x = -1.6 + Math.sin(this.playerStrugglePhase) * 0.9;
      this.localRig.rightArm.rotation.x = -1.6 - Math.sin(this.playerStrugglePhase) * 0.9;
      this.localRig.leftLeg.rotation.x = Math.sin(this.playerStrugglePhase * 1.2) * 0.85;
      this.localRig.rightLeg.rotation.x = -Math.sin(this.playerStrugglePhase * 1.2) * 0.85;
      this.localRig.body.rotation.z = Math.sin(this.playerStrugglePhase * 0.8) * 0.35;
      this.localRig.body.rotation.x = Math.cos(this.playerStrugglePhase * 0.7) * 0.28;
      this.localRig.cape.rotation.x = -0.35 - Math.abs(Math.sin(this.playerStrugglePhase * 0.5)) * 0.3;
      this.localRig.scarfTail.rotation.x = -0.45 - Math.abs(Math.cos(this.playerStrugglePhase * 0.6)) * 0.35;
    } else if (this.respawnTimer > 0) {
      this.respawnTimer -= dt;
      this.localRig.root.visible = false;
      if (this.respawnTimer <= 0) {
        this.hp = this.maxHp;
        this.gas = this.maxGas;
        this.blade = this.maxBlade;
        this.playerPos.set((Math.random() - 0.5) * 60, 18, (Math.random() - 0.5) * 60);
        this.playerVel.set(0, 0, 0);
        this.playerInvuln = 1.5;
        this.localRig.root.visible = true;
      }
    } else {
      this.updatePlayerMovement(dt);
    }

    // Thunder spears update
    this.updateSpears(dt);

    // Titans & Bosses
    this.updateTitans(dt);

    // Shockwave ring
    if (this.shockwaveActive) {
      this.shockwaveRadius += dt * 42;
      this.shockwaveRing.scale.setScalar(this.shockwaveRadius);
      (this.shockwaveRing.material as THREE.MeshBasicMaterial).opacity =
        Math.max(0, 0.78 * (1 - this.shockwaveRadius / this.shockwaveMaxRadius));
      const d = Math.hypot(
        this.playerPos.x - this.shockwaveOrigin.x,
        this.playerPos.z - this.shockwaveOrigin.z
      );
      if (Math.abs(d - this.shockwaveRadius) < 4.5 && this.playerPos.y < 14) {
        this.damagePlayer(18);
        this.playerVel.y += 14;
      }
      if (this.shockwaveRadius >= this.shockwaveMaxRadius) {
        this.shockwaveActive = false;
        this.shockwaveRing.visible = false;
      }
    }

    // Supply depots (auto-refill + green flare smoke)
    for (const s of this.supplies) {
      if (s.cooldown > 0) s.cooldown -= dt;
      s.flareTimer -= dt;
      if (s.flareTimer <= 0) {
        s.flareTimer = 0.28;
        this.emitParticle(
          s.x + (Math.random() - 0.5) * 0.6,
          3.8,
          s.z + (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 1.2,
          5.5 + Math.random() * 2.5,
          (Math.random() - 0.5) * 1.2,
          1.25,
          2.2,
          0x4ade80,
          0.6
        );
      }
      const dist = Math.hypot(this.playerPos.x - s.x, this.playerPos.z - s.z);
      if (!this.spectating && dist < 11 && this.playerPos.y < 16 && s.cooldown <= 0) {
        s.cooldown = 10;
        const spec = LOADOUTS[this.customization.loadout];
        this.gas = this.maxGas;
        this.blade = this.maxBlade;
        this.bladeStocks = spec.bladeStocks;
        this.spearsCount = this.maxSpears;
        this.hp = Math.min(this.maxHp, this.hp + 40);
        this.sound.playRefill();
        this.showBanner('Gas · Blades · Spears Replenished', 1.8);
      }
    }

    // AI Bot squad & remote multiplayer players
    this.updateOtherScouts(dt);

    // Send local state over WebSocket when online
    if (this.matchConfig.online && this.net.connected && this.net.clientId) {
      this.net.sendPlayerState({
        id: this.net.clientId,
        name: this.customization.callsign,
        isBot: false,
        cloak: this.customization.cloak,
        blade: this.customization.blade,
        scarf: this.customization.scarf,
        loadout: this.customization.loadout,
        hairColor: this.customization.hairColor,
        pos: { x: this.playerPos.x, y: this.playerPos.y, z: this.playerPos.z },
        vel: { x: this.playerVel.x, y: this.playerVel.y, z: this.playerVel.z },
        yaw: this.playerYaw,
        pitch: this.playerPitch,
        hp: this.hp,
        maxHp: this.maxHp,
        kills: this.kills,
        deaths: this.deaths,
        score: this.score,
        alive: this.respawnTimer <= 0,
        leftHook: this.localHookedLeft
          ? { x: this.localLeftTarget.x, y: this.localLeftTarget.y, z: this.localLeftTarget.z }
          : null,
        rightHook: this.localHookedRight
          ? { x: this.localRightTarget.x, y: this.localRightTarget.y, z: this.localRightTarget.z }
          : null,
        slashing: this.slashAnimTimer > 0,
        boosting: this.heldKeys.has('Space') || this.touch.boostHeld,
      });
    }

    // Throttled React HUD snapshot (~18Hz so React never stalls 60fps WebGL loop)
    const now = performance.now();
    if (now - this.lastHudEmit >= 55) {
      this.lastHudEmit = now;
      this.emitHud();
    }
  }

  private updateSpectatorCamera(dt: number) {
    this.localRig.root.visible = false;
    this.localLeftLine.visible = false;
    this.localRightLine.visible = false;
    this.localShadow.visible = false;

    let inputForward = this.touch.moveY;
    let inputRight = this.touch.moveX;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) inputForward += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) inputForward -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) inputRight += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) inputRight -= 1;
    const hLen = Math.hypot(inputForward, inputRight);
    if (hLen > 1) {
      inputForward /= hLen;
      inputRight /= hLen;
    }

    let inputUp = 0;
    if (this.heldKeys.has('Space') || this.heldKeys.has('KeyE') || this.touch.upHeld) inputUp += 1;
    if (this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.heldKeys.has('KeyQ') || this.heldKeys.has('KeyC') || this.touch.downHeld) inputUp -= 1;

    // Moving manually immediately breaks out of Follow Bot into smooth Free Cam
    if (this.spectateFollowId && (Math.abs(inputForward) > 0.1 || Math.abs(inputRight) > 0.1 || Math.abs(inputUp) > 0.1)) {
      this.spectateFollowId = null;
      this.spectatePos.copy(this.camera.position);
      this.spectateVel.set(0, 0, 0);
    }

    const followBot = this.spectateFollowId ? this.others.get(this.spectateFollowId) : null;
    if (followBot && followBot.alive && !followBot.eaten) {
      const dist = 13.5;
      const cx = followBot.x + Math.sin(this.playerYaw) * Math.cos(this.playerPitch) * dist;
      const cy = Math.max(3.5, followBot.y + 3.6 - Math.sin(this.playerPitch) * dist * 0.72);
      const cz = followBot.z + Math.cos(this.playerYaw) * Math.cos(this.playerPitch) * dist;
      _v4.set(cx, cy, cz);
      this.camera.position.lerp(_v4, 1 - Math.exp(-8.5 * dt));
      this.camera.lookAt(followBot.x, followBot.y + 1.8, followBot.z);
      this.spectatePos.copy(this.camera.position);
      this.sound.updateAmbience(Math.hypot(followBot.vx, followBot.vy, followBot.vz) * 0.4, this.currentRainAlpha * 0.55);
    } else {
      if (this.spectateFollowId) this.spectateFollowId = null;
      const fwdX = -Math.sin(this.playerYaw);
      const fwdZ = -Math.cos(this.playerYaw);
      const rgtX = Math.cos(this.playerYaw);
      const rgtZ = -Math.sin(this.playerYaw);
      const speed = 56;
      const tx = (fwdX * inputForward + rgtX * inputRight) * speed;
      const tz = (fwdZ * inputForward + rgtZ * inputRight) * speed;
      const ty = inputUp * 42;
      const blend = 1 - Math.exp(-9 * dt);
      this.spectateVel.x = THREE.MathUtils.lerp(this.spectateVel.x, tx, blend);
      this.spectateVel.y = THREE.MathUtils.lerp(this.spectateVel.y, ty, blend);
      this.spectateVel.z = THREE.MathUtils.lerp(this.spectateVel.z, tz, blend);
      this.spectatePos.addScaledVector(this.spectateVel, dt);
      const bound = WORLD_HALF_SIZE + 14;
      this.spectatePos.x = THREE.MathUtils.clamp(this.spectatePos.x, -bound, bound);
      this.spectatePos.z = THREE.MathUtils.clamp(this.spectatePos.z, -bound, bound);
      this.spectatePos.y = THREE.MathUtils.clamp(this.spectatePos.y, 2.5, 118);

      this.camera.position.copy(this.spectatePos);
      _v4.set(
        this.spectatePos.x + fwdX * Math.cos(this.playerPitch) * 20,
        this.spectatePos.y + Math.sin(this.playerPitch) * 20,
        this.spectatePos.z + fwdZ * Math.cos(this.playerPitch) * 20
      );
      this.camera.lookAt(_v4);
      this.sound.updateAmbience(this.spectateVel.length() * 0.25, this.currentRainAlpha * 0.55);
    }
  }

  private updatePlayerMovement(dt: number) {
    const spec = LOADOUTS[this.customization.loadout];

    // Move input (-1..1) from WASD/Arrows or Mobile Joystick
    let inputForward = this.touch.moveY;
    let inputRight = this.touch.moveX;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) inputForward += 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) inputForward -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) inputRight += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) inputRight -= 1;

    // A/D also gently steer camera yaw if user isn't dragging on desktop keyboard
    inputForward = THREE.MathUtils.clamp(inputForward, -1, 1);
    inputRight = THREE.MathUtils.clamp(inputRight, -1, 1);

    // Build horizontal basis from yaw
    _forward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));

    // Track dynamic titan hook targets (with shoulder offset)
    if (this.localHookedLeft && this.localLeftTitanId) {
      const t = this.titans.find((x) => x.id === this.localLeftTitanId && x.alive);
      if (t) {
        this.localLeftTarget.set(
          t.x - Math.cos(t.yaw) * 1.8,
          t.height * 0.8,
          t.z + Math.sin(t.yaw) * 1.8
        );
      } else {
        this.localHookedLeft = false;
        this.localLeftTitanId = null;
      }
    }
    if (this.localHookedRight && this.localRightTitanId) {
      const t = this.titans.find((x) => x.id === this.localRightTitanId && x.alive);
      if (t) {
        this.localRightTarget.set(
          t.x + Math.cos(t.yaw) * 1.8,
          t.height * 0.8,
          t.z - Math.sin(t.yaw) * 1.8
        );
      } else {
        this.localHookedRight = false;
        this.localRightTitanId = null;
      }
    }

    const hooked = this.localHookedLeft || this.localHookedRight;
    const boostHeld =
      this.touch.boostHeld || (this.heldKeys.has('Space') && (hooked || !this.playerOnGround));

    // Ground/air movement acceleration
    const moveAccel = this.playerOnGround ? 62 : hooked ? 38 : 26;
    this.playerVel.x += (_forward.x * inputForward + _right.x * inputRight) * moveAccel * dt;
    this.playerVel.z += (_forward.z * inputForward + _right.z * inputRight) * moveAccel * dt;

    // Anime-authentic ODM dual-anchor pendulum swing, slingshot tension & gas-boost whip physics
    let gasBurn = 0;
    if (hooked) {
      // Smart fly-by auto-release for structure hooks so whipping past a building keeps your speed instead of yo-yoing backward
      const camDirX = -Math.sin(this.playerYaw);
      const camDirZ = -Math.cos(this.playerYaw);
      const hSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
      if (inputForward >= 0 && hSpeed > 18) {
        if (this.localHookedLeft && !this.localLeftTitanId) {
          const lx = this.localLeftTarget.x - this.playerPos.x;
          const lz = this.localLeftTarget.z - this.playerPos.z;
          const ld = Math.hypot(lx, lz);
          if (ld < 15 && (lx * camDirX + lz * camDirZ) / Math.max(0.1, ld) < -0.32) {
            this.localHookedLeft = false;
            this.localLeftLine.visible = false;
            this.playerVel.x += camDirX * 5;
            this.playerVel.z += camDirZ * 5;
          }
        }
        if (this.localHookedRight && !this.localRightTitanId) {
          const rx = this.localRightTarget.x - this.playerPos.x;
          const rz = this.localRightTarget.z - this.playerPos.z;
          const rd = Math.hypot(rx, rz);
          if (rd < 15 && (rx * camDirX + rz * camDirZ) / Math.max(0.1, rd) < -0.32) {
            this.localHookedRight = false;
            this.localRightLine.visible = false;
            this.playerVel.x += camDirX * 5;
            this.playerVel.z += camDirZ * 5;
          }
        }
      }
    }

    const stillHooked = this.localHookedLeft || this.localHookedRight;
    if (stillHooked) {
      _v3.set(0, 0, 0);
      let count = 0;
      if (this.localHookedLeft) {
        _v3.add(this.localLeftTarget);
        count++;
      }
      if (this.localHookedRight) {
        _v3.add(this.localRightTarget);
        count++;
      }
      _v3.divideScalar(count);
      _v1.subVectors(_v3, this.playerPos);
      const dist = Math.max(0.5, _v1.length());
      _v1.divideScalar(dist);

      const hasGas = this.gas > 0.5;
      // Pendulum redirect: cancel outward stretching speed and convert it into smooth curved swing arc!
      const radialSpeed = this.playerVel.dot(_v1);
      if (radialSpeed < 0) {
        this.playerVel.addScaledVector(_v1, -radialSpeed * Math.min(1, dt * 11));
      }

      // Reel pull toward anchor (tighter & snappier when dual-hooked or gas-boosting!)
      const dualBonus = count === 2 ? 1.18 : 1.0;
      const pull = (boostHeld && hasGas ? spec.reelSpeed * 1.55 : spec.reelSpeed * 0.92) * dualBonus;
      this.playerVel.addScaledVector(_v1, pull * dt);

      // Anime gas-burst forward thrust along camera aim for crisp sweeping turns & nape dives
      if (boostHeld && hasGas) {
        this.camera.getWorldDirection(_v2);
        this.playerVel.addScaledVector(_v2, spec.boostForce * 0.65 * dt);
      }

      // Heroic upward lift while hooked (clears streets & rooftops smoothly without dragging)
      this.playerVel.y += (boostHeld && hasGas ? 40 : 32) * dt;
      if (this.playerPos.y < 3.6 && this.playerVel.y < 10) {
        this.playerVel.y += 30 * dt;
      }

      // Strong lateral swing control with A/D (or left stick) to arc cleanly around Titans!
      if (Math.abs(inputRight) > 0.1) {
        this.playerVel.x += _right.x * inputRight * 28 * dt;
        this.playerVel.z += _right.z * inputRight * 28 * dt;
      }

      // Clamp blistering top speed smoothly so physics stay exciting yet controllable
      const maxSpd = boostHeld && hasGas ? 86 : 66;
      const curSpd = this.playerVel.length();
      if (curSpd > maxSpd) {
        this.playerVel.multiplyScalar(maxSpd / curSpd);
      }

      gasBurn += boostHeld ? spec.gasBurnRate * 1.45 : spec.gasBurnRate * 0.42;
    } else if (boostHeld && this.gas > 0.5) {
      this.camera.getWorldDirection(_v2);
      this.playerVel.addScaledVector(_v2, spec.boostForce * dt);
      gasBurn += spec.gasBurnRate * 1.25;
    }

    if (gasBurn > 0 && this.gas > 0) {
      this.gas = Math.max(0, this.gas - gasBurn * dt);
      // High-pressure gas puff trail
      if (Math.random() < 0.72) {
        this.emitParticle(
          this.playerPos.x + (Math.random() - 0.5) * 0.5,
          this.playerPos.y + 0.9,
          this.playerPos.z + (Math.random() - 0.5) * 0.5,
          -this.playerVel.x * 0.12,
          -this.playerVel.y * 0.12,
          -this.playerVel.z * 0.12,
          0.42,
          0.36,
          0xe9eef4,
          0.5
        );
      }
    } else if (!stillHooked && !boostHeld && this.playerOnGround) {
      // Gentle slow passive gas pressure regeneration on ground
      this.gas = Math.min(this.maxGas, this.gas + 5.5 * dt);
    }

    // Jump buffering + coyote time
    if (this.playerOnGround) this.coyoteTimer = 0.12;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0) {
      this.playerVel.y = 20;
      this.playerOnGround = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      this.playerSquash = 0.16; // jump takeoff stretch
      this.burstParticles(this.playerPos.x, this.playerPos.y + 0.15, this.playerPos.z, 5, 6, 0.32, 0.28, 0xd9d2c5, -1);
    }

    // Gravity + weather wind nudge
    const weather = WEATHER_PRESETS[this.weatherTarget];
    this.playerVel.y -= 26 * dt;
    if (!this.playerOnGround) {
      this.playerVel.x += weather.windX * 0.35 * dt;
      this.playerVel.z += weather.windZ * 0.35 * dt;
    }

    // Damping
    const drag = this.playerOnGround ? 5.2 : stillHooked ? 0.55 : 0.38;
    const damp = Math.exp(-drag * dt);
    this.playerVel.x *= damp;
    this.playerVel.z *= damp;
    if (!stillHooked) this.playerVel.y *= Math.exp(-0.18 * dt);

    // Substepped position integration & 2-pass AABB pushout so high-speed ODM never tunnels/clips into buildings
    const moveDist = this.playerVel.length() * dt;
    const substeps = Math.max(1, Math.min(6, Math.ceil(moveDist / 0.95)));
    const subDt = dt / substeps;
    const playerRadius = 1.3; // includes base stone plinth overhang
    const bound = WORLD_HALF_SIZE - 4;
    let floorY = 0;
    this.playerOnGround = false;

    for (let step = 0; step < substeps; step++) {
      this.playerPos.addScaledVector(this.playerVel, subDt);

      // Perimeter wall bounds
      if (this.playerPos.x < -bound) { this.playerPos.x = -bound; this.playerVel.x = Math.max(0, this.playerVel.x); }
      if (this.playerPos.x > bound) { this.playerPos.x = bound; this.playerVel.x = Math.min(0, this.playerVel.x); }
      if (this.playerPos.z < -bound) { this.playerPos.z = -bound; this.playerVel.z = Math.max(0, this.playerVel.z); }
      if (this.playerPos.z > bound) { this.playerPos.z = bound; this.playerVel.z = Math.min(0, this.playerVel.z); }
      if (this.playerPos.y > 95) { this.playerPos.y = 95; this.playerVel.y = Math.min(0, this.playerVel.y); }

      floorY = 0;
      for (let iter = 0; iter < 2; iter++) {
        for (let i = 0; i < this.structures.length; i++) {
          const st = this.structures[i];
          if (st.destroyed) continue;
          const extra = st.isTree ? 0 : 0.45; // account for stone base plinth
          const rx = st.halfW + extra + playerRadius;
          const rz = st.halfD + extra + playerRadius;
          const dx = Math.abs(this.playerPos.x - st.x);
          const dz = Math.abs(this.playerPos.z - st.z);
          if (dx < rx && dz < rz) {
            if (this.playerPos.y >= st.height - 1.25 && this.playerVel.y <= 5) {
              floorY = Math.max(floorY, st.height);
            } else if (this.playerPos.y < st.height - 1.25) {
              const pushX = rx - dx;
              const pushZ = rz - dz;
              if (pushX < pushZ) {
                const sign = this.playerPos.x >= st.x ? 1 : -1;
                this.playerPos.x += sign * pushX;
                if (this.playerVel.x * sign < 0) this.playerVel.x *= 0.12;
              } else {
                const sign = this.playerPos.z >= st.z ? 1 : -1;
                this.playerPos.z += sign * pushZ;
                if (this.playerVel.z * sign < 0) this.playerVel.z *= 0.12;
              }
            }
          }
        }
      }
    }

    if (this.playerPos.y <= floorY) {
      this.playerPos.y = floorY;
      this.playerVel.y = Math.max(0, this.playerVel.y);
      this.playerOnGround = !hooked;
    }

    const speed = this.playerVel.length();
    const speedKmh = speed * 2.25;
    if (speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = speedKmh;

    // Update audio wind/gas hiss
    this.sound.updateAmbience(
      THREE.MathUtils.clamp((gasBurn > 0 ? 0.55 : 0) + speed / 85, 0, 1),
      this.currentRainAlpha
    );

    // Update Scout visual rig with smooth yaw damping, leg stride, banking, and slash FX
    this.localRig.root.position.copy(this.playerPos);
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const targetYaw =
      horizSpeed > 4.2 && (!this.playerOnGround || inputForward > 0.2)
        ? Math.atan2(-this.playerVel.x, -this.playerVel.z)
        : this.playerYaw;
    let yawDiff = targetYaw - this.playerVisualYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.playerVisualYaw += yawDiff * Math.min(1, 11 * dt);

    // Landing impact squash + dust burst
    if (this.playerOnGround && !this.wasOnGround) {
      this.playerSquash = -0.18;
      this.burstParticles(this.playerPos.x, floorY + 0.15, this.playerPos.z, 7, 8, 0.38, 0.32, 0xd9d2c5, -1.5);
    }
    this.wasOnGround = this.playerOnGround;
    this.playerSquash = THREE.MathUtils.damp(this.playerSquash, 0, 12, dt);

    const bankAngle = this.playerOnGround
      ? 0
      : THREE.MathUtils.clamp(-yawDiff * 0.7 - inputRight * 0.22, -0.45, 0.45);
    this.localRig.root.rotation.set(0, this.playerVisualYaw, 0);
    this.localRig.body.rotation.z = THREE.MathUtils.damp(this.localRig.body.rotation.z, bankAngle, 9, dt);

    // Squash & stretch scale for snappy jump/land feel
    const sy = 1 + this.playerSquash;
    const sxz = 1 - this.playerSquash * 0.45;
    this.localRig.body.scale.set(sxz, sy, sxz);

    const forwardTilt = this.playerOnGround
      ? THREE.MathUtils.clamp(horizSpeed * 0.016, 0, 0.22)
      : THREE.MathUtils.clamp(speed / 40, 0.12, 0.74);
    this.localRig.body.rotation.x = THREE.MathUtils.damp(this.localRig.body.rotation.x, -forwardTilt, 9, dt);

    // Billowing multi-panel cape & dual-segment whipping scarf tail
    // NEGATIVE rotation.x drapes hanging -Y panels OUTWARD behind (+Z), never into the torso!
    const windAmt = Math.hypot(weather.windX, weather.windZ) * 0.06;
    const flutter = Math.sin(this.elapsedTime * 15) * (0.06 + Math.min(0.1, speed / 210));
    this.localRig.cape.rotation.x = Math.min(
      -0.18,
      -0.28 - Math.min(0.92, speed / 34) - windAmt + flutter
    );
    this.localRig.capeLeft.rotation.x = -0.04 - Math.sin(this.elapsedTime * 17 + 0.8) * (0.05 + Math.min(0.12, speed / 150));
    this.localRig.capeRight.rotation.x = -0.04 - Math.cos(this.elapsedTime * 16 + 0.2) * (0.05 + Math.min(0.12, speed / 150));
    this.localRig.capeLeft.rotation.z = -0.08 - Math.min(0.16, speed / 180) - Math.sin(this.elapsedTime * 11) * 0.04;
    this.localRig.capeRight.rotation.z = 0.08 + Math.min(0.16, speed / 180) + Math.cos(this.elapsedTime * 11) * 0.04;
    this.localRig.scarfTail.rotation.x = Math.min(
      -0.24,
      -0.36 - Math.min(0.88, speed / 35) - windAmt - Math.sin(this.elapsedTime * 18 + 0.5) * 0.14
    );
    this.localRig.scarfTip.rotation.x = -0.18 - Math.min(0.35, speed / 95) - Math.cos(this.elapsedTime * 21) * 0.2;
    this.localRig.scarfTail.rotation.z = Math.cos(this.elapsedTime * 11) * (0.08 + Math.min(0.16, speed / 160));

    // Ground run stride + footstep dust puffs vs idle breathing vs aerodynamic mid-air posture
    if (this.playerOnGround && horizSpeed > 1.2) {
      this.playerRunCycle += dt * (4.2 + horizSpeed * 0.65);
      const stride = Math.min(0.88, horizSpeed * 0.082);
      const s = Math.sin(this.playerRunCycle);
      this.localRig.leftLeg.rotation.x = s * stride;
      this.localRig.rightLeg.rotation.x = -s * stride;
      this.localRig.body.position.y = Math.abs(Math.cos(this.playerRunCycle)) * 0.08;
      if ((s >= 0 && this.playerStepSign < 0) || (s < 0 && this.playerStepSign >= 0)) {
        this.playerStepSign = s >= 0 ? 1 : -1;
        this.emitParticle(
          this.playerPos.x + (Math.random() - 0.5) * 0.4,
          floorY + 0.08,
          this.playerPos.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 2.5,
          1.4,
          (Math.random() - 0.5) * 2.5,
          0.32,
          0.26,
          0xcfc6b8,
          1
        );
      }
    } else if (this.playerOnGround) {
      this.localRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.localRig.leftLeg.rotation.x, 0, 12, dt);
      this.localRig.rightLeg.rotation.x = THREE.MathUtils.damp(this.localRig.rightLeg.rotation.x, 0, 12, dt);
      this.localRig.body.position.y = Math.sin(this.elapsedTime * 2.4) * 0.04;
    } else {
      const airKnee = hooked ? 0.58 : 0.34;
      this.localRig.leftLeg.rotation.x = THREE.MathUtils.damp(this.localRig.leftLeg.rotation.x, airKnee, 8, dt);
      this.localRig.rightLeg.rotation.x = THREE.MathUtils.damp(
        this.localRig.rightLeg.rotation.x,
        airKnee + 0.18,
        8,
        dt
      );
      this.localRig.body.position.y = THREE.MathUtils.damp(this.localRig.body.position.y, 0, 10, dt);
    }

    // Dynamic cross-slash torso twist & grappling arm reach pose
    if (this.slashAnimTimer > 0) {
      this.slashAnimTimer -= dt;
      const slashProgress = 1 - Math.max(0, this.slashAnimTimer) / 0.24;
      this.localRig.bladeSlashArc.visible = true;
      this.localRig.bladeSlashArc.rotation.z = (-1.45 + slashProgress * 3.1) * this.slashSide;
      (this.localRig.bladeSlashArc.material as THREE.MeshBasicMaterial).opacity =
        Math.max(0, (1 - slashProgress) * 0.94);
      this.localRig.body.rotation.y = Math.sin(slashProgress * Math.PI) * 0.58 * this.slashSide;
      this.localRig.leftArm.rotation.x = -1.85 + slashProgress * 0.9;
      this.localRig.rightArm.rotation.x = -1.85 + slashProgress * 0.9;
      this.localRig.leftArm.rotation.z = -0.35 * this.slashSide;
      this.localRig.rightArm.rotation.z = 0.35 * this.slashSide;
    } else {
      this.localRig.bladeSlashArc.visible = false;
      this.localRig.body.rotation.y = THREE.MathUtils.damp(this.localRig.body.rotation.y, 0, 12, dt);
      const armSwing =
        this.playerOnGround && horizSpeed > 1.2 ? Math.sin(this.playerRunCycle) * 0.3 : 0;
      const reachL = this.localHookedLeft ? -0.95 : -0.35 - forwardTilt * 0.55 - armSwing;
      const reachR = this.localHookedRight ? -0.95 : -0.35 - forwardTilt * 0.55 + armSwing;
      this.localRig.leftArm.rotation.x = THREE.MathUtils.damp(this.localRig.leftArm.rotation.x, reachL, 12, dt);
      this.localRig.rightArm.rotation.x = THREE.MathUtils.damp(this.localRig.rightArm.rotation.x, reachR, 12, dt);
      this.localRig.leftArm.rotation.z = THREE.MathUtils.damp(this.localRig.leftArm.rotation.z, this.localHookedLeft ? -0.22 : 0, 10, dt);
      this.localRig.rightArm.rotation.z = THREE.MathUtils.damp(this.localRig.rightArm.rotation.z, this.localHookedRight ? 0.22 : 0, 10, dt);
    }

    // Contact shadow grounding
    this.localShadow.position.set(this.playerPos.x, floorY + 0.08, this.playerPos.z);
    const sAlpha = THREE.MathUtils.clamp(0.55 - (this.playerPos.y - floorY) * 0.015, 0.1, 0.55);
    (this.localShadow.material as THREE.MeshBasicMaterial).opacity = sAlpha;

    // ODM cables
    this.updateCableLine(this.localLeftLine, this.localHookedLeft, this.localLeftTarget, -0.5);
    this.updateCableLine(this.localRightLine, this.localHookedRight, this.localRightTarget, 0.5);

    // Smooth third-person chase camera with dynamic FOV widening at high speed
    const desiredFov = THREE.MathUtils.clamp(68 + speed * 0.26, 68, 86);
    if (Math.abs(this.camera.fov - desiredFov) > 0.15) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, desiredFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    const camDist = 7.4 + Math.min(3.8, speed * 0.045);
    const camX = this.playerPos.x + Math.sin(this.playerYaw) * Math.cos(this.playerPitch) * camDist;
    const camY = Math.max(1.8, this.playerPos.y + 2.85 - Math.sin(this.playerPitch) * camDist);
    const camZ = this.playerPos.z + Math.cos(this.playerYaw) * Math.cos(this.playerPitch) * camDist;

    _v4.set(camX, camY, camZ);
    if (this.cameraShake > 0) {
      _v4.x += (Math.random() - 0.5) * this.cameraShake * 1.4;
      _v4.y += (Math.random() - 0.5) * this.cameraShake * 1.4;
    }

    this.camera.position.lerp(_v4, 1 - Math.exp(-16 * dt));
    _v1.set(
      this.playerPos.x - Math.sin(this.playerYaw) * 14,
      this.playerPos.y + 2.4 + Math.sin(this.playerPitch) * 10,
      this.playerPos.z - Math.cos(this.playerYaw) * 14
    );
    this.camera.lookAt(_v1);

    // Keep shadow map frustum tightly centered on player
    this.sunLight.position.set(this.playerPos.x + 65, this.playerPos.y + 115, this.playerPos.z + 55);
    this.sunLight.target.position.copy(this.playerPos);
  }

  private updateCableLine(line: THREE.Line, active: boolean, target: THREE.Vector3, sideOffset: number) {
    line.visible = active;
    if (!active) return;
    const posAttr = line.geometry.attributes.position as THREE.BufferAttribute;
    const hipX = this.playerPos.x + Math.cos(this.playerYaw) * sideOffset;
    const hipZ = this.playerPos.z - Math.sin(this.playerYaw) * sideOffset;
    posAttr.setXYZ(0, hipX, this.playerPos.y + 1.0, hipZ);
    posAttr.setXYZ(1, target.x, target.y, target.z);
    posAttr.needsUpdate = true;
  }

  private updateSpears(dt: number) {
    for (const s of this.spears) {
      if (!s.active) continue;
      s.life -= dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      if (Math.random() < 0.85) {
        this.emitParticle(s.pos.x, s.pos.y, s.pos.z, 0, 1.5, 0, 0.55, 0.45, 0xe8e4dc, 1);
      }

      let hit = s.life <= 0 || s.pos.y <= 0.3;
      if (!hit) {
        for (const t of this.titans) {
          if (!t.alive) continue;
          const d = Math.hypot(s.pos.x - t.x, s.pos.z - t.z);
          if (d < t.height * 0.34 + 1.8 && s.pos.y < t.height * 1.05) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        for (const st of this.structures) {
          if (st.destroyed) continue;
          if (
            Math.abs(s.pos.x - st.x) < st.halfW + 0.8 &&
            Math.abs(s.pos.z - st.z) < st.halfD + 0.8 &&
            s.pos.y < st.height
          ) {
            hit = true;
            break;
          }
        }
      }

      if (!hit && this.matchConfig.mode === 'pvp') {
        if (!this.spectating && s.ownerId !== 'local' && this.playerPos.distanceTo(s.pos) < 3.5) {
          hit = true;
        } else {
          for (const other of this.others.values()) {
            if (!other.alive || other.id === s.ownerId) continue;
            if (Math.hypot(s.pos.x - other.x, s.pos.z - other.z) < 3.2 && Math.abs(s.pos.y - (other.y + 1.2)) < 3.5) {
              hit = true;
              break;
            }
          }
        }
      }

      if (hit) {
        s.active = false;
        s.mesh.visible = false;
        this.detonateSpear(s.pos, s.ownerId);
      }
    }
  }

  private updateTitans(dt: number) {
    if (this.matchConfig.mode === 'defense' && this.hqDamageTimer > 0) {
      this.hqDamageTimer -= dt;
    }

    for (const t of this.titans) {
      const s = t.height / 10;
      if (!t.alive) {
        t.dyingTimer -= dt;
        const p = 1 - Math.max(0, t.dyingTimer) / 2.9;
        // Dramatic sway, kneel, flailing forearm reach, steam release & topple
        t.rig.body.position.y = -THREE.MathUtils.clamp(p * 2.5, 0, 1.9) * s;
        t.rig.jaw.rotation.x = 0.72;
        t.rig.leftForearm.rotation.x = -0.6;
        t.rig.rightForearm.rotation.x = -0.6;
        t.rig.root.rotation.x = THREE.MathUtils.smoothstep(p, 0.14, 0.85) * (Math.PI / 2);
        t.rig.root.rotation.z = Math.sin(p * Math.PI * 2) * 0.15 * (1 - p);
        t.rig.root.scale.setScalar(Math.max(0.01, Math.min(1, t.dyingTimer / 1.15)));
        if (Math.random() < 0.42 && t.dyingTimer > 0.3) {
          this.emitParticle(
            t.x + (Math.random() - 0.5) * 3.4 * s,
            t.height * 0.38,
            t.z + (Math.random() - 0.5) * 3.4 * s,
            (Math.random() - 0.5) * 7,
            10,
            (Math.random() - 0.5) * 7,
            1.7,
            0.95,
            0xebe6dd,
            2
          );
        }
        if (t.dyingTimer <= 0) {
          this.scene.remove(t.rig.root, t.shadow);
        }
        continue;
      }

      // Active Titan Grab & Eat Sequence (3.2s multi-phase animation)
      if (t.grabTargetId) {
        t.grabTimer += dt;
        t.rig.eyeMat.emissive.setHex(0xff2a1a);
        t.rig.eyeMat.emissiveIntensity = 1.9;
        t.rig.body.rotation.x = THREE.MathUtils.damp(t.rig.body.rotation.x, 0.14, 8, dt);
        t.rig.body.rotation.z = Math.sin(t.grabTimer * 5) * 0.04;
        t.rig.leftLeg.rotation.x = THREE.MathUtils.damp(t.rig.leftLeg.rotation.x, 0, 8, dt);
        t.rig.rightLeg.rotation.x = THREE.MathUtils.damp(t.rig.rightLeg.rotation.x, 0, 8, dt);
        t.rig.leftArm.rotation.x = THREE.MathUtils.damp(t.rig.leftArm.rotation.x, -0.4, 6, dt);
        t.rig.leftForearm.rotation.x = THREE.MathUtils.damp(t.rig.leftForearm.rotation.x, -0.35, 6, dt);

        if (t.grabTimer < 1.15) {
          // Phase 1: Lift trapped scout up high toward gaping jaw
          const liftP = t.grabTimer / 1.15;
          t.rig.rightArm.rotation.x = THREE.MathUtils.lerp(-1.2, -2.15, liftP);
          t.rig.rightArm.rotation.z = THREE.MathUtils.lerp(0, 0.36, liftP);
          t.rig.rightForearm.rotation.x = THREE.MathUtils.lerp(-0.2, -1.55, liftP);
          t.rig.head.rotation.x = THREE.MathUtils.lerp(0, -0.34, liftP);
          t.rig.jaw.rotation.x = THREE.MathUtils.lerp(0.25, 0.96, liftP);
        } else if (t.grabTimer < 1.9) {
          // Phase 2: Bring hand right to open mouth & snap jaw shut!
          const biteP = (t.grabTimer - 1.15) / 0.75;
          t.rig.rightArm.rotation.x = THREE.MathUtils.lerp(-2.15, -2.55, biteP);
          t.rig.rightArm.rotation.z = THREE.MathUtils.lerp(0.36, 0.56, biteP);
          t.rig.rightForearm.rotation.x = THREE.MathUtils.lerp(-1.55, -1.95, biteP);
          t.rig.head.rotation.x = THREE.MathUtils.lerp(-0.34, -0.1, biteP);
          t.rig.jaw.rotation.x = biteP > 0.68 ? 0.08 : 1.02;

          if (biteP > 0.68 && !t.grabBiteDone) {
            t.grabBiteDone = true;
            t.rig.rightHandAnchor.getWorldPosition(_v3);
            this.burstParticles(_v3.x, _v3.y, _v3.z, 22, 16, 0.9, 0.95, 0x991b1b, -12);
            this.sound.playHitPlayer();
            this.cameraShake = 1.35;

            if (t.grabTargetId === 'local') {
              this.deaths++;
              this.hp = 0;
              this.playerGrabbedByTitanId = null;
              const hasSurvivor = Array.from(this.others.values()).some((o) => o.alive && !o.eaten);
              const waveMode =
                this.matchConfig.mode === 'coop' ||
                this.matchConfig.mode === 'defense' ||
                this.matchConfig.mode === 'survival';
              if (waveMode && hasSurvivor) {
                this.playerEaten = true;
                this.localRig.root.visible = false;
                this.showBanner('DEVOURED · Respawning Next Round', 3.4);
              } else {
                this.finishMatch(false);
                return;
              }
            } else {
              const victim = this.others.get(t.grabTargetId);
              if (victim) {
                victim.grabbedByTitanId = null;
                victim.eaten = true;
                victim.alive = false;
                victim.hp = 0;
                victim.deaths++;
                victim.rig.root.visible = false;
                this.showBanner(`${victim.name} was devoured! Respawns next round`, 3.0);
              }
            }
          }
        } else {
          // Phase 3: Double chomp swallow & lower arm
          const doneP = (t.grabTimer - 1.9) / 1.25;
          t.rig.rightArm.rotation.x = THREE.MathUtils.lerp(-2.55, -0.35, doneP);
          t.rig.rightArm.rotation.z = THREE.MathUtils.lerp(0.56, 0, doneP);
          t.rig.rightForearm.rotation.x = THREE.MathUtils.lerp(-1.95, -0.25, doneP);
          t.rig.head.rotation.x = THREE.MathUtils.lerp(-0.1, 0.08, doneP);
          t.rig.jaw.rotation.x = Math.abs(Math.sin(doneP * Math.PI * 3)) * 0.55;
        }

        // Update world-space transform of grabbed scout directly inside the Titan's palm!
        t.rig.root.updateMatrixWorld(true);
        t.rig.rightHandAnchor.getWorldPosition(_v3);
        if (!t.grabBiteDone && t.grabTargetId === 'local') {
          this.playerPos.copy(_v3);
          this.localRig.root.position.copy(_v3);
          this.localRig.root.rotation.set(0, t.yaw + Math.PI, 0);
          // Dramatic close-up cinematic grab camera circling the Titan's face
          const camAng = t.yaw + Math.PI + Math.sin(t.grabTimer * 1.1) * 0.45;
          const camR = t.height * 0.95 + 6;
          _v4.set(
            t.x + Math.sin(camAng) * camR,
            t.height * 0.88 + 2.5,
            t.z + Math.cos(camAng) * camR
          );
          this.camera.position.lerp(_v4, 1 - Math.exp(-8 * dt));
          this.camera.lookAt(_v3.x, _v3.y + 0.6, _v3.z);
        } else if (!t.grabBiteDone && t.grabTargetId) {
          const victim = this.others.get(t.grabTargetId);
          if (victim) {
            victim.x = _v3.x;
            victim.y = _v3.y;
            victim.z = _v3.z;
            victim.rig.root.position.copy(_v3);
            victim.rig.root.rotation.set(0, t.yaw + Math.PI, 0);
            victim.rig.leftArm.rotation.x = -1.6 + Math.sin(this.elapsedTime * 16) * 0.9;
            victim.rig.rightArm.rotation.x = -1.6 - Math.sin(this.elapsedTime * 16) * 0.9;
            victim.rig.leftLeg.rotation.x = Math.sin(this.elapsedTime * 18) * 0.8;
            victim.rig.rightLeg.rotation.x = -Math.sin(this.elapsedTime * 18) * 0.8;
          }
        }

        if (t.grabTimer >= 3.15) {
          t.grabTargetId = null;
          t.grabTimer = 0;
          t.grabBiteDone = false;
          t.attackCooldown = 3.0;
          t.rig.rightArm.rotation.z = 0;
          t.rig.rightForearm.rotation.x = -0.25;
          t.rig.head.rotation.x = 0;
          t.rig.eyeMat.emissiveIntensity = t.kind === 'abnormal' || t.kind === 'colossal' ? 1.5 : 0.65;
        }
        t.rig.root.position.set(t.x, t.y, t.z);
        t.rig.root.rotation.y = t.yaw;
        t.shadow.position.set(t.x, 0.08, t.z);
        continue;
      }

      if (t.hitFlash > 0) {
        t.hitFlash -= dt;
        t.rig.skinMat.emissive.setHex(0xffffff);
        t.rig.skinMat.emissiveIntensity = 0.55;
      } else {
        t.rig.skinMat.emissive.setHex(0x000000);
        t.rig.skinMat.emissiveIntensity = 0;
      }

      if (t.recoilTimer > 0) {
        t.recoilTimer = Math.max(0, t.recoilTimer - dt);
      }

      if (t.crippleTimer > 0) {
        t.crippleTimer -= dt;
      }

      // Target Supply HQ in Defense mode, else nearest alive scout (ignore spectator!)
      let tgtX = this.playerPos.x;
      let tgtZ = this.playerPos.z;
      let tgtDist = !this.spectating && this.respawnTimer <= 0 && !this.playerEaten ? Math.hypot(this.playerPos.x - t.x, this.playerPos.z - t.z) : 9999;

      if (this.matchConfig.mode === 'defense') {
        const hqDist = Math.hypot(t.x, t.z);
        if (hqDist < tgtDist * 1.4 || tgtDist > 42) {
          tgtX = 0;
          tgtZ = 0;
          tgtDist = hqDist;
        }
        if (hqDist < 16 + t.height * 0.4 && this.hqDamageTimer <= 0) {
          const dmg = t.kind === 'colossal' ? 42 : t.kind === 'armored' ? 30 : 18;
          this.hqHp = Math.max(0, this.hqHp - dmg);
          this.hqDamageTimer = 1.1;
          this.burstParticles(0, 4, 0, 10, 14, 0.9, 0.6, 0xff9b38, -8);
          this.showBanner(`Supply HQ Under Attack · ${Math.round((this.hqHp / this.hqMaxHp) * 100)}%`, 1.4);
          if (this.hqHp <= 0) {
            this.finishMatch(false);
            return;
          }
        }
      } else {
        for (const o of this.others.values()) {
          if (!o.alive) continue;
          const od = Math.hypot(o.x - t.x, o.z - t.z);
          if (od < tgtDist * 0.85) {
            tgtDist = od;
            tgtX = o.x;
            tgtZ = o.z;
          }
        }
      }

      const distToPlayer = Math.hypot(this.playerPos.x - t.x, this.playerPos.z - t.z);
      const targetYaw = Math.atan2(t.x - tgtX, t.z - tgtZ);
      let diff = targetYaw - t.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      t.yaw += THREE.MathUtils.clamp(diff, -1.6 * dt, 1.6 * dt);

      // Head tracks target subtly
      t.rig.head.rotation.y = THREE.MathUtils.damp(
        t.rig.head.rotation.y,
        THREE.MathUtils.clamp(diff * 0.55, -0.55, 0.55),
        6,
        dt
      );

      // Dynamic nape weak-spot glow pulse (faster when close or armor shattered)
      const pulseSpeed = distToPlayer < 32 || (t.maxArmor > 0 && t.armor <= 0) ? 9.5 : 3.2;
      t.rig.napeMat.emissiveIntensity = 0.72 + Math.sin(this.elapsedTime * pulseSpeed + t.walkPhase) * 0.36;

      // Colossal continuous chest/back steam vents
      if (t.kind === 'colossal' && Math.random() < 0.42) {
        this.emitParticle(
          t.x + (Math.random() - 0.5) * 4.2 * s,
          t.y + (5.5 + Math.random() * 3) * s,
          t.z + (Math.random() - 0.5) * 3.2 * s,
          (Math.random() - 0.5) * 4,
          7.5 + Math.random() * 4,
          (Math.random() - 0.5) * 4,
          1.8,
          0.95,
          0xf2eee9,
          2.2
        );
      }

      const moveMult = t.crippleTimer > 0 ? 0.25 : 1;
      const moveSpeed = t.speed * moveMult;

      // Telegraph windup / Boss special attacks
      if (t.attackCooldown > 0) t.attackCooldown -= dt;
      if (t.windupTimer > 0) {
        t.windupTimer -= dt;
        t.rig.leftArm.rotation.x = THREE.MathUtils.damp(t.rig.leftArm.rotation.x, -2.35, 10, dt);
        t.rig.rightArm.rotation.x = THREE.MathUtils.damp(t.rig.rightArm.rotation.x, -2.35, 10, dt);
        t.rig.body.rotation.x = THREE.MathUtils.damp(t.rig.body.rotation.x, 0.16, 8, dt);
        t.rig.jaw.rotation.x = THREE.MathUtils.damp(t.rig.jaw.rotation.x, 0.78, 12, dt);
        if (t.kind === 'colossal' && t.attackType === 'steam') {
          if (Math.random() < 0.85) {
            this.emitParticle(
              t.x + (Math.random() - 0.5) * 14,
              t.height * 0.5,
              t.z + (Math.random() - 0.5) * 14,
              (Math.random() - 0.5) * 18,
              12,
              (Math.random() - 0.5) * 18,
              3.2,
              1.1,
              0xf2eee9,
              3
            );
          }
        }
        if (t.windupTimer <= 0) {
          t.telegraphText = '';
          if (t.attackType === 'steam') {
            if (distToPlayer < 28 && this.playerPos.y < 36) {
              this.damagePlayer(18);
              _v1.subVectors(this.playerPos, _v2.set(t.x, t.height * 0.5, t.z)).normalize();
              this.playerVel.addScaledVector(_v1, 46);
            }
            for (const o of this.others.values()) {
              if (!o.alive || !o.isBot) continue;
              if (Math.hypot(o.x - t.x, o.z - t.z) < 26 && o.y < 34) {
                o.hp -= 20;
                o.aiState = 'evade';
                o.aiStateTimer = 1.6;
                if (o.hp <= 0) {
                  o.alive = false;
                  o.deaths++;
                  o.respawnTimer = 4.5;
                }
              }
            }
            this.sound.playExplosion();
          } else if (t.attackType === 'slam') {
            this.shockwaveOrigin.set(t.x, 0.45, t.z);
            this.shockwaveRadius = 3;
            this.shockwaveActive = true;
            this.shockwaveRing.position.set(t.x, 0.45, t.z);
            this.shockwaveRing.visible = true;
            this.cameraShake = 1.1;
            this.sound.playExplosion();
          } else if (t.attackType === 'grab') {
            if (!this.spectating && distToPlayer < t.height * 0.62 + 5 && this.playerPos.y < t.height * 0.95) {
              const grabbed = this.tryStartTitanGrab(t, 'local');
              if (!grabbed) {
                this.damagePlayer(t.kind === 'armored' ? 28 : 20);
              }
            }
            if (!t.grabTargetId) {
              for (const o of this.others.values()) {
                if (!o.alive || !o.isBot || o.eaten || o.grabbedByTitanId) continue;
                if (Math.hypot(o.x - t.x, o.z - t.z) < t.height * 0.58 + 3.5 && o.y < t.height * 0.92) {
                  const grabbedBot = this.tryStartTitanGrab(t, o.id);
                  if (!grabbedBot) {
                    o.hp -= t.kind === 'armored' ? 22 : 14;
                    if (o.hp <= 0) {
                      o.hp = 0;
                      // Lethal low-HP hit triggers grab/eat check before normal down
                      if (!this.tryStartTitanGrab(t, o.id)) {
                        o.alive = false;
                        o.deaths++;
                        o.respawnTimer = 4.5;
                      }
                    }
                  }
                  if (t.grabTargetId) break;
                }
              }
            }
          }
        }
      } else {
        // Walk forward toward target with personality gait per Titan kind
        t.x -= Math.sin(t.yaw) * moveSpeed * dt;
        t.z -= Math.cos(t.yaw) * moveSpeed * dt;
        const gaitRate = t.kind === 'abnormal' ? 6.8 : t.kind === 'colossal' ? 2.1 : t.kind === 'armored' ? 3.8 : 3.2;
        t.walkPhase += dt * gaitRate * moveMult;
        const stride = Math.sin(t.walkPhase);

        t.rig.leftLeg.rotation.x = stride * (t.kind === 'abnormal' ? 0.62 : 0.42);
        t.rig.rightLeg.rotation.x = -stride * (t.kind === 'abnormal' ? 0.62 : 0.42);

        if (t.crippleTimer > 0) {
          // Cripple knee-drop kneel pose
          t.rig.body.position.y = THREE.MathUtils.damp(t.rig.body.position.y, -1.7 * s, 8, dt);
          t.rig.body.rotation.x = THREE.MathUtils.damp(t.rig.body.rotation.x, -0.38, 8, dt);
          t.rig.leftArm.rotation.x = THREE.MathUtils.damp(t.rig.leftArm.rotation.x, -0.9, 8, dt);
          t.rig.rightArm.rotation.x = THREE.MathUtils.damp(t.rig.rightArm.rotation.x, -0.9, 8, dt);
          t.rig.leftForearm.rotation.x = THREE.MathUtils.damp(t.rig.leftForearm.rotation.x, -0.5, 8, dt);
          t.rig.rightForearm.rotation.x = THREE.MathUtils.damp(t.rig.rightForearm.rotation.x, -0.5, 8, dt);
          t.rig.jaw.rotation.x = 0.48;
        } else if (t.kind === 'abnormal') {
          // Wild hunched sprint with windmill arms & gaping jaw
          t.rig.body.position.y = Math.abs(stride) * 0.68 * s;
          t.rig.body.rotation.x = THREE.MathUtils.damp(t.rig.body.rotation.x, -0.34, 8, dt);
          t.rig.body.rotation.z = stride * 0.15;
          t.rig.leftArm.rotation.x = -1.2 + stride * 1.15;
          t.rig.rightArm.rotation.x = -1.2 - stride * 1.15;
          t.rig.leftForearm.rotation.x = -0.35 - Math.abs(stride) * 0.45;
          t.rig.rightForearm.rotation.x = -0.35 - Math.abs(-stride) * 0.45;
          t.rig.jaw.rotation.x = THREE.MathUtils.damp(t.rig.jaw.rotation.x, 0.62, 10, dt);
          t.rig.head.rotation.z = Math.cos(t.walkPhase) * 0.18;
        } else if (t.kind === 'armored') {
          // Heavy shoulder charge gait
          t.rig.body.position.y = Math.abs(stride) * 0.36 * s;
          t.rig.body.rotation.x = THREE.MathUtils.damp(t.rig.body.rotation.x, -0.22, 8, dt);
          t.rig.body.rotation.z = stride * 0.08;
          t.rig.leftArm.rotation.x = -stride * 0.52 - 0.25;
          t.rig.rightArm.rotation.x = stride * 0.52 - 0.25;
          t.rig.leftForearm.rotation.x = -0.55 - Math.max(0, stride) * 0.3;
          t.rig.rightForearm.rotation.x = -0.55 - Math.max(0, -stride) * 0.3;
          t.rig.jaw.rotation.x = THREE.MathUtils.damp(t.rig.jaw.rotation.x, 0.22 + Math.max(0, stride) * 0.2, 8, dt);
        } else if (t.kind === 'colossal') {
          // Slow earth-shaking colossal march
          t.rig.body.position.y = Math.abs(stride) * 0.32 * s;
          t.rig.body.rotation.x = THREE.MathUtils.damp(t.rig.body.rotation.x, -0.06, 5, dt);
          t.rig.body.rotation.z = stride * 0.05;
          t.rig.leftArm.rotation.x = -stride * 0.28;
          t.rig.rightArm.rotation.x = stride * 0.28;
          t.rig.leftForearm.rotation.x = -0.22 - Math.max(0, stride) * 0.18;
          t.rig.rightForearm.rotation.x = -0.22 - Math.max(0, -stride) * 0.18;
          t.rig.jaw.rotation.x = THREE.MathUtils.damp(t.rig.jaw.rotation.x, 0.28 + Math.max(0, -stride) * 0.22, 6, dt);
        } else {
          // Pure titan waddle sway, elbow bend & occasional jaw chomp
          t.rig.body.position.y = Math.abs(stride) * 0.25 * s;
          t.rig.body.rotation.x = THREE.MathUtils.damp(t.rig.body.rotation.x, -0.08, 6, dt);
          t.rig.body.rotation.z = stride * 0.09;
          t.rig.leftArm.rotation.x = -stride * 0.35;
          t.rig.rightArm.rotation.x = stride * 0.35;
          t.rig.leftForearm.rotation.x = -0.26 - Math.max(0, stride) * 0.28;
          t.rig.rightForearm.rotation.x = -0.26 - Math.max(0, -stride) * 0.28;
          t.rig.jaw.rotation.x = 0.08 + Math.max(0, Math.sin(t.walkPhase * 1.3)) * 0.32;
          t.rig.head.rotation.z = Math.sin(t.walkPhase * 0.5) * 0.08;
        }

        // Heavy footstep dust & proximity tremor for Armored / Colossal bosses
        if ((t.kind === 'armored' || t.kind === 'colossal') && t.crippleTimer <= 0) {
          if ((stride >= 0 && t.stompSign < 0) || (stride < 0 && t.stompSign >= 0)) {
            t.stompSign = stride >= 0 ? 1 : -1;
            this.burstParticles(t.x, 0.4, t.z, t.kind === 'colossal' ? 10 : 6, 12, 1.4, 0.75, 0xc8bfb0, -2);
            if (t.kind === 'colossal' && distToPlayer < 85) {
              this.cameraShake = Math.max(this.cameraShake, Math.max(0.08, 0.42 * (1 - distToPlayer / 85)));
            }
          }
        }

        // Hit recoil snap-back overlay
        if (t.recoilTimer > 0) {
          t.rig.body.rotation.x += (t.recoilTimer / 0.36) * 0.32;
          t.rig.head.rotation.x = -(t.recoilTimer / 0.36) * 0.28;
        } else {
          t.rig.head.rotation.x = THREE.MathUtils.damp(t.rig.head.rotation.x, 0, 8, dt);
        }

        // Bosses smash through destructible buildings!
        if (t.kind === 'armored' || t.kind === 'colossal') {
          for (const st of this.structures) {
            if (st.destroyed || st.isTree) continue;
            if (Math.hypot(st.x - t.x, st.z - t.z) < st.halfW + 6.5) {
              this.destroyStructure(st, true);
            }
          }
        }

        // Trigger attack telegraphs
        if (t.attackCooldown <= 0) {
          if (t.kind === 'colossal' && distToPlayer < 32) {
            t.attackType = Math.random() < 0.5 ? 'steam' : 'slam';
            t.windupTimer = 1.6;
            t.attackCooldown = 6.2;
            t.telegraphText =
              t.attackType === 'steam' ? 'Steam Burst Incoming · Pull Back' : 'Shockwave Slam · Go Airborne';
            this.sound.playTitanRoar();
          } else if (t.kind === 'armored' && distToPlayer < 26) {
            t.attackType = Math.random() < 0.45 ? 'slam' : 'grab';
            t.windupTimer = 1.15;
            t.attackCooldown = 4.0;
            t.telegraphText = t.attackType === 'slam' ? 'Ground Slam · Stay High' : '';
          } else if (distToPlayer < t.height * 0.65 + 4 && this.playerPos.y < t.height * 0.92) {
            t.attackType = 'grab';
            t.windupTimer = 0.72;
            t.attackCooldown = 2.6;
          }
        }
      }

      // Keep inside arena
      const b = WORLD_HALF_SIZE - 14;
      t.x = THREE.MathUtils.clamp(t.x, -b, b);
      t.z = THREE.MathUtils.clamp(t.z, -b, b);
      t.rig.root.position.set(t.x, t.y, t.z);
      t.rig.root.rotation.y = t.yaw;
      t.shadow.position.set(t.x, 0.08, t.z);
    }

    this.titans = this.titans.filter((t) => t.alive || t.dyingTimer > 0);
  }

  private findBotStructureAnchor(
    bx: number,
    by: number,
    bz: number,
    gx: number,
    gz: number,
    side: -1 | 1 = 1,
    excludePos: THREE.Vector3 | null = null
  ): { pos: THREE.Vector3; structureId: string | null } | null {
    const dirX = gx - bx;
    const dirZ = gz - bz;
    const dirLen = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / dirLen;
    const nz = dirZ / dirLen;
    const rx = -nz;
    const rz = nx;

    let bestScore = -Infinity;
    let bestAnchor: AnchorPoint | null = null;
    for (let i = 0; i < this.anchors.length; i++) {
      const a = this.anchors[i];
      if (a.y < 6) continue;
      if (a.structureId) {
        const st = this.structures.find((s) => s.id === a.structureId);
        if (st && st.destroyed) continue;
      }
      if (excludePos && Math.hypot(a.x - excludePos.x, a.z - excludePos.z) < 6 && Math.abs(a.y - excludePos.y) < 6) {
        continue;
      }
      const dx = a.x - bx;
      const dz = a.z - bz;
      const d = Math.hypot(dx, dz);
      if (d < 10 || d > 92) continue;
      const fwdDot = (dx * nx + dz * nz) / d;
      if (fwdDot < 0.22) continue;
      if (!this.hasLineOfSight(bx, by + 1.4, bz, a.x, a.y, a.z, a.structureId)) continue;
      const latDot = ((dx * rx + dz * rz) / d) * side;
      const heightBonus = a.y > by + 2 ? 16 : a.y < by - 5 ? -14 : 4;
      const idealDistPenalty = Math.abs(d - 42) * 0.25;
      const score = fwdDot * 52 + latDot * 18 + heightBonus - idealDistPenalty;
      if (score > bestScore) {
        bestScore = score;
        bestAnchor = a;
      }
    }
    return bestAnchor
      ? { pos: new THREE.Vector3(bestAnchor.x, bestAnchor.y, bestAnchor.z), structureId: bestAnchor.structureId }
      : null;
  }

  private updateBotHookSlot(
    o: OtherScout,
    side: -1 | 1,
    goalX: number,
    goalZ: number,
    dt: number,
    preferredTitan: TitanEntity | null,
    forceRelease = false
  ) {
    const isLeft = side === -1;
    let hook = isLeft ? o.leftHook : o.rightHook;
    let timer = isLeft ? o.leftHookTimer : o.rightHookTimer;
    let titanId = isLeft ? o.leftHookTitanId : o.rightHookTitanId;
    let structId = isLeft ? o.leftHookStructureId : o.rightHookStructureId;

    if (forceRelease) {
      hook = null;
      timer = 0;
      titanId = null;
      structId = null;
    } else {
      timer = Math.max(0, timer - dt);
      // Validate existing structure hook isn't destroyed or passed behind
      if (hook && !titanId && structId) {
        const st = this.structures.find((s) => s.id === structId);
        if (!st || st.destroyed) {
          hook = null;
          timer = 0;
          structId = null;
        }
      }
      // Track moving Titan shoulder hook dynamically ONLY while alive & close & clear LOS
      if (hook && titanId) {
        const t = this.titans.find((x) => x.id === titanId && x.alive);
        if (!t) {
          hook = null;
          timer = 0;
          titanId = null;
        } else {
          const s = t.height / 10;
          const sx = t.x + Math.cos(t.yaw) * side * 2.1 * s;
          const sy = t.height * 0.82;
          const sz = t.z - Math.sin(t.yaw) * side * 2.1 * s;
          const dist = Math.hypot(sx - o.x, sy - o.y, sz - o.z);
          if (dist > 60 || dist < 4) {
            hook = null;
            timer = 0;
            titanId = null;
          } else {
            hook.set(sx, sy, sz);
          }
        }
      }

      // Auto-release structure hook after whipping past it (preserves anime forward momentum!)
      if (hook && !titanId) {
        const hx = hook.x - o.x;
        const hz = hook.z - o.z;
        const hd = Math.hypot(hx, hz);
        const hSpd = Math.hypot(o.vx, o.vz);
        if (hd < 11 || timer <= 0 || (hSpd > 14 && (hx * o.vx + hz * o.vz) / Math.max(0.1, hd * hSpd) < -0.25)) {
          hook = null;
          timer = 0;
          structId = null;
        }
      }

      // Acquire a crisp new persistent hook when empty
      if (!hook) {
        if (preferredTitan && preferredTitan.alive) {
          const s = preferredTitan.height / 10;
          const sx = preferredTitan.x + Math.cos(preferredTitan.yaw) * side * 2.1 * s;
          const sy = preferredTitan.height * 0.82;
          const sz = preferredTitan.z - Math.sin(preferredTitan.yaw) * side * 2.1 * s;
          const d = Math.hypot(sx - o.x, sy - o.y, sz - o.z);
          if (d <= 56 && d >= 6 && this.hasLineOfSight(o.x, o.y + 1.4, o.z, sx, sy, sz, null)) {
            hook = new THREE.Vector3(sx, sy, sz);
            titanId = preferredTitan.id;
            structId = null;
            timer = 1.1;
          }
        }
        if (!hook) {
          const exclude = isLeft ? o.rightHook : o.leftHook;
          const found = this.findBotStructureAnchor(o.x, o.y, o.z, goalX, goalZ, side, exclude);
          if (found) {
            hook = found.pos;
            structId = found.structureId;
            titanId = null;
            timer = 0.85 + Math.random() * 0.65;
            this.burstParticles(found.pos.x, found.pos.y, found.pos.z, 2, 6, 0.28, 0.22, 0xffd27a, -8);
          }
        }
      }
    }

    if (isLeft) {
      o.leftHook = hook;
      o.leftHookTimer = timer;
      o.leftHookTitanId = titanId;
      o.leftHookStructureId = structId;
    } else {
      o.rightHook = hook;
      o.rightHookTimer = timer;
      o.rightHookTitanId = titanId;
      o.rightHookStructureId = structId;
    }
  }

  private updateOtherScouts(dt: number) {
    const bound = WORLD_HALF_SIZE - 8;
    const aliveTitans = this.titans.filter((t) => t.alive);
    const botList = Array.from(this.others.values());

    // Priority check: is ANY comrade or player currently grabbed by a Titan?
    const grabbingTitan = aliveTitans.find((t) => t.grabTargetId && !t.grabBiteDone) || null;

    for (let bi = 0; bi < botList.length; bi++) {
      const o = botList[bi];
      if (!o.alive) {
        o.rig.root.visible = false;
        o.leftLine.visible = false;
        o.rightLine.visible = false;
        // Eaten bots wait until next wave/round to respawn!
        if (o.isBot && !o.eaten) {
          o.respawnTimer -= dt;
          if (o.respawnTimer <= 0) {
            o.alive = true;
            o.hp = o.maxHp;
            o.gas = 100;
            o.spears = 1;
            o.x = (Math.random() - 0.5) * 90;
            o.y = 20;
            o.z = this.matchConfig.mode === 'pvp' ? (Math.random() - 0.5) * 90 : 58 + (Math.random() - 0.5) * 20;
            o.vx = 0; o.vy = 0; o.vz = 0;
            o.aiState = 'approach';
            o.leftHook = null;
            o.rightHook = null;
            o.leftHookTimer = 0;
            o.rightHookTimer = 0;
            o.passTimer = 0;
            o.spinRoll = 0;
          }
        }
        continue;
      }

      if (o.grabbedByTitanId) {
        o.rig.root.visible = true;
        o.leftLine.visible = false;
        o.rightLine.visible = false;
        continue;
      }

      o.rig.root.visible = true;
      if (o.isBot) {
        const spec = LOADOUTS[o.loadout];
        o.aiPhase += dt;
        o.aiStateTimer -= dt;
        o.attackCooldown = Math.max(0, o.attackCooldown - dt);
        o.spearCooldown = Math.max(0, o.spearCooldown - dt);
        if (o.passTimer > 0) o.passTimer = Math.max(0, o.passTimer - dt);
        if (o.spinRoll > 0) o.spinRoll = Math.max(0, o.spinRoll - dt * 11);

        if (o.aiStateTimer <= 0) {
          o.aiStateTimer = 1.2 + Math.random() * 1.4;
          if (Math.random() < 0.42) o.strafeDir = -o.strafeDir;
          o.hookToggle = -o.hookToggle;
        }

        let goalX = o.x;
        let goalY = 18;
        let goalZ = o.z;
        let desiredSpeed = 42 + (o.loadout === 'acrobat' ? 10 : o.loadout === 'slayer' ? 5 : 0);
        let boostNow = false;
        let hookTitan: TitanEntity | null = null;
        let dualHookWanted = false;
        let forceDropHooks = false;

        // 1. Check Boss AoE danger (Colossal steam / Armored shockwave slam) OR front grab windup cone!
        const activeDanger = aliveTitans.find((t) => {
          const d = Math.hypot(o.x - t.x, o.z - t.z);
          if ((t.kind === 'colossal' || t.kind === 'armored') && t.windupTimer > 0 && (t.attackType === 'steam' || t.attackType === 'slam') && d < 46) {
            return true;
          }
          if (t.windupTimer > 0 && t.attackType === 'grab' && d < t.height * 0.95 + 10 && o.y < t.height * 1.05) {
            const toBotX = (o.x - t.x) / Math.max(0.1, d);
            const toBotZ = (o.z - t.z) / Math.max(0.1, d);
            const frontDot = toBotX * -Math.sin(t.yaw) + toBotZ * -Math.cos(t.yaw);
            return frontDot > 0.35;
          }
          return false;
        });

        // 2. Resupply check (never abandon a comrade mid-grab rescue!)
        const isRescueBot = Boolean(
          grabbingTitan &&
          grabbingTitan.grabTargetId !== o.id &&
          this.matchConfig.mode !== 'pvp' &&
          Math.hypot(o.x - grabbingTitan.x, o.z - grabbingTitan.z) < 125
        );
        const needsSupply =
          !isRescueBot &&
          (o.hp < 42 || o.gas < 22 || (o.spears === 0 && o.loadout === 'thunder')) &&
          this.supplies.length > 0;

        if (isRescueBot && grabbingTitan) {
          // PRIORITY 1: ANIME HEROIC RESCUE — full gas boost straight behind the grabbing Titan's nape!
          o.aiState = 'strike';
          this.getTitanNapeWorldPos(grabbingTitan, _v1);
          const dNape = Math.hypot(o.x - _v1.x, o.y - _v1.y, o.z - _v1.z);
          goalX = _v1.x;
          goalY = _v1.y + 1.0;
          goalZ = _v1.z;
          desiredSpeed = 62;
          boostNow = true;
          hookTitan = dNape <= 56 ? grabbingTitan : null;
          dualHookWanted = dNape <= 52;

          if (o.spears > 0 && o.spearCooldown <= 0 && dNape > 12 && dNape < 56) {
            if (this.hasLineOfSight(o.x, o.y + 1.4, o.z, _v1.x, _v1.y, _v1.z, null)) {
              o.spears--;
              o.spearCooldown = 5.5;
              _v3.set(o.x, o.y + 1.5, o.z);
              _v4.set(_v1.x - o.x, _v1.y - o.y, _v1.z - o.z).normalize();
              this.launchSpear(o.id, _v3, _v4, 118);
            }
          }

          if (o.attackCooldown <= 0 && dNape < 11.5 + (grabbingTitan.height / 10) * 2.2) {
            o.attackCooldown = 1.65;
            o.slashTimer = 0.24;
            o.spinRoll = Math.PI * 2;
            const saveDmg = Math.max(40, Math.round(spec.slashDamage * 0.6));
            grabbingTitan.hp -= saveDmg;
            grabbingTitan.hitFlash = 0.16;
            grabbingTitan.recoilTimer = 0.36;
            this.burstParticles(_v1.x, _v1.y, _v1.z, 12, 18, 0.55, 0.45, 0xc82424, -14);
            if (grabbingTitan.hp <= 0) {
              o.kills++;
              o.score += 320;
              this.killTitan(grabbingTitan, false, false);
            }
          }
        } else if (activeDanger) {
          // PRIORITY 2: Evade steam, shockwave slam, or Titan grab windup cone cleanly airborne!
          o.aiState = 'evade';
          const awayX = o.x - activeDanger.x;
          const awayZ = o.z - activeDanger.z;
          const awayLen = Math.hypot(awayX, awayZ) || 1;
          goalX = activeDanger.x + (awayX / awayLen) * 54 + Math.cos(activeDanger.yaw) * o.strafeDir * 18;
          goalZ = activeDanger.z + (awayZ / awayLen) * 54 - Math.sin(activeDanger.yaw) * o.strafeDir * 18;
          goalY = activeDanger.attackType === 'slam' ? 36 : activeDanger.attackType === 'steam' ? 32 : Math.max(activeDanger.height * 1.15, 22);
          desiredSpeed = 58;
          boostNow = true;
          o.passTimer = 0;
        } else if (needsSupply) {
          // PRIORITY 3: Rooftop-to-depot fast resupply
          o.aiState = 'supply';
          let bestSup = this.supplies[0];
          let bestD = Infinity;
          for (const s of this.supplies) {
            const sd = Math.hypot(o.x - s.x, o.z - s.z);
            if (sd < bestD) {
              bestD = sd;
              bestSup = s;
            }
          }
          goalX = bestSup.x;
          goalY = bestD > 20 ? 15 : 4.5;
          goalZ = bestSup.z;
          desiredSpeed = 48;
          boostNow = bestD > 18;
          if (bestD < 12 && o.y < 14) {
            o.hp = Math.min(o.maxHp, o.hp + 55);
            o.gas = 100;
            o.spears = Math.max(o.spears, 1);
            this.burstParticles(bestSup.x, 3, bestSup.z, 7, 9, 0.5, 0.45, 0x4ade80, 2);
          }
        } else if (o.passTimer > 0) {
          // Post-slash high-speed peel-away arc (authentic anime follow-through!)
          o.aiState = 'flank_nape';
          goalX = o.x + o.passDirX * 36;
          goalY = THREE.MathUtils.clamp(o.y + o.passDirY * 18, 16, 46);
          goalZ = o.z + o.passDirZ * 36;
          desiredSpeed = 52;
          boostNow = true;
          dualHookWanted = false;
        } else if (this.matchConfig.mode === 'pvp') {
          // ANIME HIGH-SPEED PvP AERIAL DUEL
          o.aiState = 'duel';
          let tgtId = 'local';
          let tgtX = this.playerPos.x;
          let tgtY = this.playerPos.y;
          let tgtZ = this.playerPos.z;
          let tgtVx = this.playerVel.x;
          let tgtVz = this.playerVel.z;
          let tgtDist = !this.spectating && this.respawnTimer <= 0 ? Math.hypot(o.x - tgtX, o.z - tgtZ) : 9999;

          for (const other of botList) {
            if (other.id === o.id || !other.alive) continue;
            const d = Math.hypot(o.x - other.x, o.z - other.z);
            if (d < tgtDist) {
              tgtDist = d;
              tgtId = other.id;
              tgtX = other.x;
              tgtY = other.y;
              tgtZ = other.z;
              tgtVx = other.vx;
              tgtVz = other.vz;
            }
          }

          o.aiTargetId = tgtId;
          const angle = Math.atan2(o.x - tgtX, o.z - tgtZ) + o.strafeDir * 1.1;
          const weaveDist = tgtDist > 26 ? 6 : 12;
          goalX = tgtX + tgtVx * 0.28 + Math.sin(angle) * weaveDist;
          goalZ = tgtZ + tgtVz * 0.28 + Math.cos(angle) * weaveDist;
          goalY = THREE.MathUtils.clamp(tgtY + 3 + Math.sin(o.aiPhase * 2.6) * 7, 7, 44);
          desiredSpeed = tgtDist > 22 ? 54 : 48;
          boostNow = tgtDist > 16;

          // Target-led Thunder Spear with real LOS check
          if (o.spears > 0 && o.spearCooldown <= 0 && tgtDist > 16 && tgtDist < 54) {
            const leadT = tgtDist / 104;
            const lx = tgtX + tgtVx * leadT;
            const lz = tgtZ + tgtVz * leadT;
            if (this.hasLineOfSight(o.x, o.y + 1.5, o.z, lx, tgtY + 1.2, lz, null)) {
              o.spears--;
              o.spearCooldown = 4.5 + Math.random() * 1.8;
              _v3.set(o.x, o.y + 1.5, o.z);
              _v4.set(lx - o.x, tgtY + 1.1 - o.y, lz - o.z).normalize();
              this.launchSpear(o.id, _v3, _v4, 104);
            }
          }

          // Blazing slash pass-through then peel out!
          if (o.attackCooldown <= 0 && tgtDist < 9.5 && Math.abs(o.y - tgtY) < 7) {
            o.attackCooldown = 1.65 + Math.random() * 0.55;
            o.slashTimer = 0.24;
            o.spinRoll = Math.PI * 2;
            const fLen = Math.hypot(o.vx, o.vz) || 1;
            o.passDirX = o.vx / fLen + o.strafeDir * (-o.vz / fLen) * 0.45;
            o.passDirZ = o.vz / fLen + o.strafeDir * (o.vx / fLen) * 0.45;
            o.passDirY = 0.55;
            o.passTimer = 0.72;
            if (tgtId === 'local') {
              this.damagePlayer(12);
              if (this.hp <= 0) {
                o.kills++;
                o.score += 350;
                this.checkMatchEnd();
              }
            } else {
              const victim = this.others.get(tgtId);
              if (victim && victim.alive) {
                victim.hp -= 28;
                this.burstParticles(victim.x, victim.y + 1.2, victim.z, 8, 14, 0.45, 0.38, 0xffd27a, -12);
                if (victim.hp <= 0) {
                  victim.alive = false;
                  victim.deaths++;
                  victim.respawnTimer = 3.5;
                  o.kills++;
                  o.score += 320;
                  this.checkMatchEnd();
                }
              }
            }
          }
        } else if (aliveTitans.length > 0) {
          // COORDINATED SURVEY CORPS SQUAD TACTICS
          const assignedTitan = aliveTitans[bi % aliveTitans.length];
          let target =
            aliveTitans.find((t) => t.id === o.aiTargetId) ||
            assignedTitan;
          o.aiTargetId = target.id;

          this.getTitanNapeWorldPos(target, _v1);
          const distToNape = Math.hypot(o.x - _v1.x, o.z - _v1.z);
          const s = target.height / 10;

          // Unique radial flank slot behind the Titan's neck so bots fan out cleanly
          const slotOffset = ((bi % 3) - 1) * 0.48;
          const flankAngle = target.yaw + slotOffset;
          const orbitRadius = 15 + 5 * s;
          const flankX = target.x + Math.sin(flankAngle) * orbitRadius;
          const flankZ = target.z + Math.cos(flankAngle) * orbitRadius;

          // Smart LOS-checked, velocity-led Thunder Spear against Armored/Colossal bosses
          if (
            o.spears > 0 &&
            o.spearCooldown <= 0 &&
            (target.armor > 0 || (target.kind === 'colossal' && o.loadout === 'thunder')) &&
            distToNape > 16 &&
            distToNape < 62 &&
            this.elapsedTime > 10
          ) {
            if (this.hasLineOfSight(o.x, o.y + 1.5, o.z, _v1.x, _v1.y, _v1.z, null)) {
              const leadT = distToNape / 108;
              const tx = _v1.x - Math.sin(target.yaw) * target.speed * leadT * 0.7;
              const tz = _v1.z - Math.cos(target.yaw) * target.speed * leadT * 0.7;
              o.spears--;
              o.spearCooldown = target.armor > 0 ? 11 : 16;
              _v3.set(o.x, o.y + 1.6, o.z);
              _v4.set(tx - o.x, _v1.y - o.y, tz - o.z).normalize();
              this.launchSpear(o.id, _v3, _v4, 108);
            }
          }

          const toBotX = o.x - target.x;
          const toBotZ = o.z - target.z;
          const behindDot =
            (toBotX * Math.sin(target.yaw) + toBotZ * Math.cos(target.yaw)) /
            Math.max(0.1, Math.hypot(toBotX, toBotZ));

          if (distToNape > 34) {
            // Fast rooftop-to-rooftop anime approach using alternating persistent hooks!
            o.aiState = 'approach';
            goalX = flankX;
            goalZ = flankZ;
            goalY = Math.max(target.height * 0.98, 19);
            desiredSpeed = 52;
            boostNow = true;
            hookTitan = null;
            dualHookWanted = false;
          } else if (behindDot > 0.28 && o.attackCooldown < 1.1) {
            // BLAZING ANIME DUAL-HOOK NAPE DIVE!
            o.aiState = 'strike';
            goalX = _v1.x;
            goalY = _v1.y + 0.7;
            goalZ = _v1.z;
            desiredSpeed = 62;
            boostNow = true;
            hookTitan = target;
            dualHookWanted = true;
          } else {
            // High graceful flank arc swinging behind the Titan's shoulders out of grab reach
            o.aiState = 'flank_nape';
            const arcAng = flankAngle + Math.sin(o.aiPhase * 1.1) * 0.55;
            goalX = target.x + Math.sin(arcAng) * (orbitRadius + 3);
            goalY = Math.max(_v1.y + 5.5, 18);
            goalZ = target.z + Math.cos(arcAng) * (orbitRadius + 3);
            desiredSpeed = 44;
            boostNow = distToNape > 19;
            hookTitan = target;
            dualHookWanted = false;
          }

          // Execute carving corkscrew pass-through nape strike & peel away!
          const realNapeDist = Math.hypot(o.x - _v1.x, o.y - _v1.y, o.z - _v1.z);
          if (o.attackCooldown <= 0 && realNapeDist < 10.5 + s * 2.2) {
            o.attackCooldown = 3.6 + Math.random() * 1.4;
            o.slashTimer = 0.25;
            o.spinRoll = Math.PI * 2;
            // Peel away smoothly upward & laterally like the anime!
            const pdx = _v1.x - o.x;
            const pdz = _v1.z - o.z;
            const pdLen = Math.hypot(pdx, pdz) || 1;
            o.passDirX = (pdx / pdLen) * 0.8 + o.strafeDir * (-pdz / pdLen) * 0.65;
            o.passDirZ = (pdz / pdLen) * 0.8 + o.strafeDir * (pdx / pdLen) * 0.65;
            o.passDirY = 0.68;
            o.passTimer = 1.05;
            forceDropHooks = true;

            const isBoss = target.kind === 'armored' || target.kind === 'colossal';
            const lastTitanFactor = aliveTitans.length === 1 && !isBoss ? 0.5 : 1;
            const baseAssistDmg = isBoss ? 14 : Math.round(spec.slashDamage * 0.28);
            const dmg = Math.max(8, Math.round(baseAssistDmg * lastTitanFactor));
            if (target.armor > 0) {
              target.armor = Math.max(0, target.armor - 10);
              if (target.armor === 0) this.shatterBossArmor(target);
            } else {
              if (!this.spectating && aliveTitans.length === 1 && target.hp <= dmg && this.respawnTimer <= 0 && !this.playerEaten) {
                target.hp = Math.max(12, target.hp);
              } else {
                target.hp -= dmg;
              }
              target.hitFlash = 0.14;
              target.recoilTimer = 0.28;
              this.burstParticles(_v1.x, _v1.y, _v1.z, 10, 16, 0.55, 0.42, 0xc82424, -16);
              if (target.hp <= 0) {
                o.kills++;
                o.score += isBoss ? 650 : 200;
                this.killTitan(target, false, false);
              }
            }
          }
        } else {
          // Formation rooftop patrol while waiting for wave spawn
          const patrolAng = o.aiPhase * 0.62 + bi * 2.1;
          goalX = Math.cos(patrolAng) * 52;
          goalZ = Math.sin(patrolAng) * 52;
          goalY = 24 + Math.sin(o.aiPhase * 1.5) * 6;
          desiredSpeed = 40;
        }

        // Update persistent LOS-verified ODM grappling hooks!
        if (forceDropHooks) {
          this.updateBotHookSlot(o, -1, goalX, goalZ, dt, null, true);
          this.updateBotHookSlot(o, 1, goalX, goalZ, dt, null, true);
        } else if (dualHookWanted) {
          this.updateBotHookSlot(o, -1, goalX, goalZ, dt, hookTitan);
          this.updateBotHookSlot(o, 1, goalX, goalZ, dt, hookTitan);
        } else {
          const primarySide: -1 | 1 = o.hookToggle < 0 ? -1 : 1;
          const secondarySide: -1 | 1 = primarySide === -1 ? 1 : -1;
          this.updateBotHookSlot(o, primarySide, goalX, goalZ, dt, hookTitan);
          this.updateBotHookSlot(o, secondarySide, goalX, goalZ, dt, hookTitan, !(primarySide === -1 ? o.leftHook : o.rightHook));
        }

        // Smart lookahead obstacle avoidance (vault smoothly over rooftops instead of hitting walls!)
        const dx = goalX - o.x;
        const dy = goalY - o.y;
        const dz = goalZ - o.z;
        const dGoal = Math.hypot(dx, dy, dz) || 1;
        let dirX = dx / dGoal;
        let dirY = dy / dGoal;
        let dirZ = dz / dGoal;

        const lookDist = 13;
        if (!this.hasLineOfSight(o.x, o.y + 1.2, o.z, o.x + dirX * lookDist, o.y + dirY * lookDist, o.z + dirZ * lookDist, null)) {
          // Vault upward and curve sideways around the obstructing building
          dirY = Math.max(dirY, 0.72);
          const sideX = -dirZ * o.strafeDir;
          const sideZ = dirX * o.strafeDir;
          dirX = dirX * 0.45 + sideX * 0.85;
          dirZ = dirZ * 0.45 + sideZ * 0.85;
          const nLen = Math.hypot(dirX, dirY, dirZ) || 1;
          dirX /= nLen; dirY /= nLen; dirZ /= nLen;
        }

        const tvx = dirX * desiredSpeed;
        const tvy = dirY * (desiredSpeed * 0.78);
        const tvz = dirZ * desiredSpeed;

        // Add subtle real pendulum pull toward active grappling anchor for organic swinging arcs!
        let pullX = 0;
        let pullY = 0;
        let pullZ = 0;
        if (o.leftHook || o.rightHook) {
          let hCount = 0;
          let tx = 0; let ty = 0; let tz = 0;
          if (o.leftHook) { tx += o.leftHook.x; ty += o.leftHook.y; tz += o.leftHook.z; hCount++; }
          if (o.rightHook) { tx += o.rightHook.x; ty += o.rightHook.y; tz += o.rightHook.z; hCount++; }
          tx /= hCount; ty /= hCount; tz /= hCount;
          const hx = tx - o.x;
          const hy = ty - o.y;
          const hz = tz - o.z;
          const hd = Math.max(1, Math.hypot(hx, hy, hz));
          pullX = (hx / hd) * 18;
          pullY = (hy / hd) * 14 + 5;
          pullZ = (hz / hd) * 18;
        }

        const steerRate = boostNow ? 5.0 : 3.4;
        o.vx = THREE.MathUtils.damp(o.vx, tvx + pullX * 0.45, steerRate, dt);
        o.vy = THREE.MathUtils.damp(o.vy, tvy + pullY * 0.45, steerRate, dt);
        o.vz = THREE.MathUtils.damp(o.vz, tvz + pullZ * 0.45, steerRate, dt);

        // Passive gas management & crisp anime gas trails
        if (boostNow) {
          o.gas = Math.max(0, o.gas - 2.8 * dt);
          if (Math.random() < 0.55) {
            this.emitParticle(o.x, o.y + 0.9, o.z, -o.vx * 0.14, -o.vy * 0.14, -o.vz * 0.14, 0.38, 0.3, 0xe8eef4, 0.4);
          }
        } else {
          o.gas = Math.min(100, o.gas + 6.5 * dt);
        }

        o.x += o.vx * dt;
        o.y += o.vy * dt;
        o.z += o.vz * dt;

        // Building & tree collision pushout (bots vault cleanly instead of vibrating inside walls!)
        let floorY = 2.6;
        for (const st of this.structures) {
          if (st.destroyed) continue;
          const sx = Math.abs(o.x - st.x);
          const sz = Math.abs(o.z - st.z);
          if (sx < st.halfW + 1.5 && sz < st.halfD + 1.5) {
            if (o.y >= st.height - 1.6) {
              floorY = Math.max(floorY, st.height + 0.5);
            } else {
              const pushX = st.halfW + 1.5 - sx;
              const pushZ = st.halfD + 1.5 - sz;
              if (pushX < pushZ) {
                o.x += o.x >= st.x ? pushX : -pushX;
                o.vx *= 0.25;
                o.vy = Math.max(o.vy, 16);
              } else {
                o.z += o.z >= st.z ? pushZ : -pushZ;
                o.vz *= 0.25;
                o.vy = Math.max(o.vy, 16);
              }
            }
          }
        }

        o.x = THREE.MathUtils.clamp(o.x, -bound, bound);
        o.z = THREE.MathUtils.clamp(o.z, -bound, bound);
        o.y = THREE.MathUtils.clamp(o.y, floorY, 68);

        const hSpeed = Math.hypot(o.vx, o.vz);
        if (hSpeed > 1.5) {
          o.yaw = Math.atan2(-o.vx, -o.vz);
        }
      }

      // Smooth visual orientation, banking, leg/arm stride, and slash FX for BOTH bots & online players
      let dyaw = o.yaw - o.visualYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      o.visualYaw += dyaw * Math.min(1, 10 * dt);

      const speed = Math.hypot(o.vx, o.vy, o.vz);
      const onRoofOrGround = o.y <= 2.9;
      o.rig.root.position.set(o.x, o.y, o.z);
      o.rig.root.rotation.set(0, o.visualYaw, 0);
      o.rig.body.rotation.x = THREE.MathUtils.damp(
        o.rig.body.rotation.x,
        onRoofOrGround ? -0.1 : -THREE.MathUtils.clamp(speed / 44, 0.14, 0.7),
        8,
        dt
      );
      const targetBank = THREE.MathUtils.clamp(-dyaw * 0.65, -0.42, 0.42);
      if (o.spinRoll > 0.01) {
        o.rig.body.rotation.z = targetBank + o.spinRoll;
      } else {
        o.rig.body.rotation.z = THREE.MathUtils.damp(
          o.rig.body.rotation.z,
          targetBank,
          8,
          dt
        );
      }
      // NEGATIVE rotation.x streams hanging cloak & scarf outward behind (+Z)
      o.rig.cape.rotation.x = Math.min(
        -0.18,
        -0.26 - Math.min(0.9, speed / 34) - Math.sin(this.elapsedTime * 13 + o.aiPhase) * 0.08
      );
      o.rig.capeLeft.rotation.x = -0.04 - Math.sin(this.elapsedTime * 15 + o.aiPhase) * 0.08;
      o.rig.capeRight.rotation.x = -0.04 - Math.cos(this.elapsedTime * 15 + o.aiPhase) * 0.08;
      o.rig.scarfTail.rotation.x = Math.min(
        -0.24,
        -0.34 - Math.min(0.86, speed / 36) - Math.sin(this.elapsedTime * 16 + o.aiPhase) * 0.12
      );
      o.rig.scarfTip.rotation.x = -0.18 - Math.cos(this.elapsedTime * 18 + o.aiPhase) * 0.16;
      o.rig.scarfTail.rotation.z = Math.cos(this.elapsedTime * 10 + o.aiPhase) * 0.1;

      if (onRoofOrGround && speed > 1.5) {
        o.runCycle += dt * (5 + speed * 0.4);
        o.rig.leftLeg.rotation.x = Math.sin(o.runCycle) * 0.65;
        o.rig.rightLeg.rotation.x = -Math.sin(o.runCycle) * 0.65;
        o.rig.body.position.y = Math.abs(Math.cos(o.runCycle)) * 0.07;
      } else {
        o.rig.leftLeg.rotation.x = THREE.MathUtils.damp(o.rig.leftLeg.rotation.x, 0.45, 7, dt);
        o.rig.rightLeg.rotation.x = THREE.MathUtils.damp(o.rig.rightLeg.rotation.x, 0.62, 7, dt);
        o.rig.body.position.y = Math.sin(this.elapsedTime * 2.5 + o.aiPhase) * 0.04;
      }

      if (o.slashTimer > 0) {
        o.slashTimer -= dt;
        const p = 1 - Math.max(0, o.slashTimer) / 0.22;
        o.rig.bladeSlashArc.visible = true;
        o.rig.bladeSlashArc.rotation.z = -1.2 + p * 2.6;
        (o.rig.bladeSlashArc.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - p) * 0.85);
        o.rig.body.rotation.y = Math.sin(p * Math.PI) * 0.48;
        o.rig.leftArm.rotation.x = -1.7 + p * 0.6;
        o.rig.rightArm.rotation.x = -1.7 + p * 0.6;
      } else {
        o.rig.bladeSlashArc.visible = false;
        o.rig.body.rotation.y = THREE.MathUtils.damp(o.rig.body.rotation.y, 0, 10, dt);
        o.rig.leftArm.rotation.x = o.leftHook ? -0.9 : -0.45;
        o.rig.rightArm.rotation.x = o.rightHook ? -0.9 : -0.45;
      }

      // Anchor cables from hip canisters
      o.leftLine.visible = Boolean(o.leftHook);
      if (o.leftHook) {
        const attr = o.leftLine.geometry.attributes.position as THREE.BufferAttribute;
        attr.setXYZ(0, o.x - Math.cos(o.visualYaw) * 0.48, o.y + 0.98, o.z + Math.sin(o.visualYaw) * 0.48);
        attr.setXYZ(1, o.leftHook.x, o.leftHook.y, o.leftHook.z);
        attr.needsUpdate = true;
      }
      o.rightLine.visible = Boolean(o.rightHook);
      if (o.rightHook) {
        const attr = o.rightLine.geometry.attributes.position as THREE.BufferAttribute;
        attr.setXYZ(0, o.x + Math.cos(o.visualYaw) * 0.48, o.y + 0.98, o.z - Math.sin(o.visualYaw) * 0.48);
        attr.setXYZ(1, o.rightHook.x, o.rightHook.y, o.rightHook.z);
        attr.needsUpdate = true;
      }
    }
  }

  private updateWeather(dt: number) {
    if (this.mode === 'playing' && this.matchConfig.weather === 'dynamic') {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = 38;
        this.weatherIndex = (this.weatherIndex + 1) % WEATHER_ORDER.length;
        this.weatherTarget = WEATHER_ORDER[this.weatherIndex];
        this.showBanner(`Weather Shift · ${WEATHER_PRESETS[this.weatherTarget].name}`, 2.2);
        if (this.matchConfig.online && this.net.currentRoom?.hostId === this.net.clientId) {
          this.net.sendWeatherSync(this.weatherTarget);
        }
      }
    }

    const preset = WEATHER_PRESETS[this.weatherTarget];
    const blend = 1 - Math.exp(-0.9 * dt);
    _skyColor.setHex(preset.skyHex);
    _fogColor.setHex(preset.fogHex);
    _sunColor.setHex(preset.sunHex);
    _hemiSky.setHex(preset.hemiSky);
    _hemiGround.setHex(preset.hemiGround);

    // Storm lightning flash
    if (this.weatherTarget === 'rain') {
      this.nextLightning -= dt;
      if (this.nextLightning <= 0) {
        this.nextLightning = 6 + Math.random() * 8;
        this.lightningFlash = 1.0;
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);

    (this.scene.background as THREE.Color).lerp(_skyColor, blend);
    this.fog.color.lerp(_fogColor, blend);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, preset.fogDensity, blend);
    this.sunLight.color.lerp(_sunColor, blend);
    this.sunLight.intensity = THREE.MathUtils.lerp(
      this.sunLight.intensity,
      preset.sunIntensity + this.lightningFlash * 3.2,
      blend * 2
    );
    this.hemiLight.color.lerp(_hemiSky, blend);
    this.hemiLight.groundColor.lerp(_hemiGround, blend);
    this.hemiLight.intensity = THREE.MathUtils.lerp(this.hemiLight.intensity, preset.hemiIntensity, blend);

    // Update rain streaks
    this.currentRainAlpha = THREE.MathUtils.lerp(this.currentRainAlpha, preset.rainAlpha, blend);
    const rainMat = this.rainLines.material as THREE.LineBasicMaterial;
    rainMat.opacity = this.currentRainAlpha;
    this.rainLines.visible = this.currentRainAlpha > 0.03;

    if (this.rainLines.visible) {
      const cx = this.camera.position.x;
      const cz = this.camera.position.z;
      const fall = 46 * dt;
      const windX = preset.windX * 2.5 * dt;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        this.rainPos[idx] -= windX;
        this.rainPos[idx + 1] -= fall;
        if (this.rainPos[idx + 1] < 0) {
          this.rainPos[idx] = cx + (Math.random() - 0.5) * 95;
          this.rainPos[idx + 1] = 48 + Math.random() * 20;
          this.rainPos[idx + 2] = cz + (Math.random() - 0.5) * 95;
        }
        this.rainPos[idx + 3] = this.rainPos[idx] - preset.windX * 0.16;
        this.rainPos[idx + 4] = this.rainPos[idx + 1] - 2.6;
        this.rainPos[idx + 5] = this.rainPos[idx + 2] - 0.2;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    }
  }

  private updateParticles(dt: number) {
    let anyChanged = false;
    for (let i = 0; i < this.particleCount; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const s = p.size * (0.4 + 0.6 * (p.life / p.maxLife));
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.scale.setScalar(s);
      _dummy.rotation.set(p.life * 2, p.life * 3, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
      this.particleMesh.setColorAt(i, p.color);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
      if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    }
  }

  private projectToScreen(worldPos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    _v2.copy(worldPos).project(this.camera);
    const visible = _v2.z < 1 && _v2.z > -1;
    return {
      x: (_v2.x * 0.5 + 0.5) * 100,
      y: (-_v2.y * 0.5 + 0.5) * 100,
      visible,
    };
  }

  private emitHud() {
    const leftFound = this.localHookedLeft
      ? { pos: this.localLeftTarget, titanId: this.localLeftTitanId }
      : this.findBestAnchor(-1);
    const rightFound = this.localHookedRight
      ? { pos: this.localRightTarget, titanId: this.localRightTitanId }
      : this.findBestAnchor(1, leftFound?.pos ?? null);

    const ls = leftFound ? this.projectToScreen(leftFound.pos) : { x: 45, y: 50, visible: false };
    const rs = rightFound ? this.projectToScreen(rightFound.pos) : { x: 55, y: 50, visible: false };
    const inSafeBounds = (p: { x: number; y: number; visible: boolean }) =>
      p.visible && p.x >= 7 && p.x <= 93 && p.y >= 14 && p.y <= 84;

    // Closest Titan nape (or PvP enemy scout) lock check
    let napeLocked = false;
    let napeX = 50;
    let napeY = 50;
    let napeDist = 999;
    let targetIsPlayer = false;
    let targetLabel = '';

    for (const t of this.titans) {
      if (!t.alive) continue;
      this.getTitanNapeWorldPos(t, _v1);
      const d = this.playerPos.distanceTo(_v1);
      if (d < 46 && d < napeDist) {
        if (!this.hasLineOfSight(this.playerPos.x, this.playerPos.y + 1.5, this.playerPos.z, _v1.x, _v1.y, _v1.z, null)) {
          continue;
        }
        const sp = this.projectToScreen(_v1);
        if (sp.visible && sp.x > 10 && sp.x < 90 && sp.y > 12 && sp.y < 85) {
          napeDist = d;
          napeX = sp.x;
          napeY = sp.y;
          napeLocked = d <= LOADOUTS[this.customization.loadout].slashRange + t.height * 0.3;
          targetLabel = t.armor > 0 ? 'ARMOR' : 'NAPE';
          targetIsPlayer = false;
        }
      }
    }

    if (this.matchConfig.mode === 'pvp') {
      for (const o of this.others.values()) {
        if (!o.alive) continue;
        _v1.set(o.x, o.y + 1.5, o.z);
        const d = this.playerPos.distanceTo(_v1);
        if (d < 44 && d < napeDist) {
          const sp = this.projectToScreen(_v1);
          if (sp.visible && sp.x > 10 && sp.x < 90 && sp.y > 12 && sp.y < 85) {
            napeDist = d;
            napeX = sp.x;
            napeY = sp.y;
            napeLocked = d <= LOADOUTS[this.customization.loadout].slashRange + 3;
            targetLabel = o.name;
            targetIsPlayer = true;
          }
        }
      }
    }

    // Off-screen nearest threat directional indicator
    let threatDir: 'none' | 'left' | 'right' | 'behind' = 'none';
    let threatDistance = 999;
    let threatLabel = '';
    this.camera.getWorldDirection(_forward);
    _forward.y = 0;
    if (_forward.lengthSq() > 0.001) _forward.normalize();
    _right.set(-_forward.z, 0, _forward.x);

    const checkThreat = (tx: number, tz: number, label: string) => {
      const dx = tx - this.playerPos.x;
      const dz = tz - this.playerPos.z;
      const d = Math.hypot(dx, dz);
      if (d < 4 || d >= threatDistance) return;
      const fwdDot = (dx * _forward.x + dz * _forward.z) / d;
      if (fwdDot > 0.65) return; // already in front view
      threatDistance = d;
      threatLabel = label;
      const rightDot = (dx * _right.x + dz * _right.z) / d;
      if (fwdDot < -0.7 && Math.abs(rightDot) < 0.5) {
        threatDir = 'behind';
      } else {
        threatDir = rightDot >= 0 ? 'right' : 'left';
      }
    };

    for (const t of this.titans) {
      if (!t.alive) continue;
      checkThreat(
        t.x,
        t.z,
        t.kind === 'colossal' ? 'Colossal' : t.kind === 'armored' ? 'Armored' : 'Titan'
      );
    }
    if (this.matchConfig.mode === 'pvp') {
      for (const o of this.others.values()) {
        if (!o.alive) continue;
        checkThreat(o.x, o.z, o.name);
      }
    }

    // Projected overhead scout/bot health bars with wide range & vertical de-overlap
    const viewOrigin = this.spectating ? this.camera.position : this.playerPos;
    const scoutMarkers: ScoutMarkerHud[] = [];
    for (const o of this.others.values()) {
      if (!o.alive && !o.grabbedByTitanId) continue;
      _v1.set(o.x, o.y + 3.2, o.z);
      const d = viewOrigin.distanceTo(_v1);
      if (d > 190) continue;
      const sp = this.projectToScreen(_v1);
      if (inSafeBounds(sp)) {
        const hpVal = Math.round(Math.max(0, o.hp));
        scoutMarkers.push({
          id: o.id,
          name: o.name,
          screenX: sp.x,
          screenY: sp.y,
          distance: Math.round(d),
          hp: hpVal,
          maxHp: o.maxHp,
          hpPct: Math.max(0, Math.min(100, (hpVal / Math.max(1, o.maxHp)) * 100)),
          isEnemy: this.matchConfig.mode === 'pvp',
          isBot: o.isBot,
          grabbed: Boolean(o.grabbedByTitanId),
          eaten: Boolean(o.eaten),
        });
      }
    }
    // Sort top-to-bottom and nudge overlapping labels apart so names never collide
    scoutMarkers.sort((a, b) => a.screenY - b.screenY);
    for (let i = 1; i < scoutMarkers.length; i++) {
      for (let j = 0; j < i; j++) {
        if (
          Math.abs(scoutMarkers[i].screenX - scoutMarkers[j].screenX) < 15 &&
          Math.abs(scoutMarkers[i].screenY - scoutMarkers[j].screenY) < 8.5
        ) {
          scoutMarkers[i].screenY = Math.min(78, scoutMarkers[j].screenY + 9);
        }
      }
    }

    const boss = this.titans.find((t) => t.alive && (t.kind === 'armored' || t.kind === 'colossal'));

    const squad: SquadMemberHud[] = [
      {
        id: 'local',
        name: this.customization.callsign,
        hp: Math.round(this.hp),
        maxHp: this.maxHp,
        kills: this.kills,
        score: Math.round(this.score),
        isBot: false,
        isLocal: true,
        alive: this.respawnTimer <= 0 && !this.playerEaten,
        eaten: this.playerEaten,
        grabbed: Boolean(this.playerGrabbedByTitanId),
        cloak: this.customization.cloak,
      },
      ...Array.from(this.others.values()).map((o) => ({
        id: o.id,
        name: o.name,
        hp: Math.round(Math.max(0, o.hp)),
        maxHp: o.maxHp,
        kills: o.kills,
        score: Math.round(o.score),
        isBot: o.isBot,
        isLocal: false,
        alive: o.alive,
        eaten: o.eaten,
        grabbed: Boolean(o.grabbedByTitanId),
        cloak: o.cloak,
      })),
    ];

    const nearSupply = this.supplies.some(
      (s) => Math.hypot(this.playerPos.x - s.x, this.playerPos.z - s.z) < 15 && s.cooldown <= 0
    );

    this.callbacks.onHudUpdate({
      hp: Math.round(this.hp),
      maxHp: this.maxHp,
      gas: Math.round(this.gas),
      maxGas: this.maxGas,
      blade: Math.round(this.blade),
      maxBlade: this.maxBlade,
      bladeStocks: this.bladeStocks,
      spears: this.spearsCount,
      maxSpears: this.maxSpears,
      speedKmh: Math.round(this.playerVel.length() * 2.25),
      kills: this.kills,
      deaths: this.deaths,
      score: Math.round(this.score),
      combo: this.combo,
      comboTimer: this.comboTimer,
      wave: this.wave,
      maxWaves: this.maxWaves,
      titansRemaining: this.titans.filter((t) => t.alive).length,
      timeRemaining: Math.max(0, Math.ceil(this.matchTimeLimit - this.elapsedTime)),
      elapsedTime: Math.round(this.elapsedTime * 10) / 10,
      currentWeather: this.weatherTarget,
      bossActive: Boolean(boss),
      bossName: boss
        ? boss.kind === 'colossal'
          ? 'Colossal Titan'
          : 'Armored Titan'
        : '',
      bossHp: boss ? Math.round(Math.max(0, boss.hp)) : 0,
      bossMaxHp: boss ? boss.maxHp : 1,
      bossArmor: boss ? Math.round(Math.max(0, boss.armor)) : 0,
      bossMaxArmor: boss ? boss.maxArmor : 0,
      bossTelegraph: boss ? boss.telegraphText : '',
      squad,
      reticle: {
        hasLeftAnchor: inSafeBounds(ls),
        hasRightAnchor: inSafeBounds(rs),
        leftScreenX: ls.x,
        leftScreenY: ls.y,
        rightScreenX: rs.x,
        rightScreenY: rs.y,
        leftHooked: this.localHookedLeft,
        rightHooked: this.localHookedRight,
        napeLocked,
        napeScreenX: napeX,
        napeScreenY: napeY,
        napeDistance: Math.round(napeDist),
        targetIsPlayer,
        targetLabel,
      },
      threatDir,
      threatDistance: threatDir === 'none' ? 0 : Math.round(threatDistance),
      threatLabel,
      scoutMarkers,
      nearSupply,
      eventBanner: this.eventBanner,
      hitMarkerSeq: this.hitMarkerSeq,
      hitMarkerCrit: this.hitMarkerCrit,
      damageSeq: this.damageSeq,
      grabbedByTitan: Boolean(this.playerGrabbedByTitanId),
      eatenWaitingRound: this.playerEaten,
      isEndless: this.endlessActive,
      spectating: this.spectating,
      spectateTargetName: this.spectateFollowId ? this.others.get(this.spectateFollowId)?.name ?? '' : '',
      hqHp: this.matchConfig.mode === 'defense' ? Math.round(this.hqHp) : undefined,
      hqMaxHp: this.matchConfig.mode === 'defense' ? this.hqMaxHp : undefined,
      connectedPlayers: this.matchConfig.online ? (this.net.currentRoom?.players.length || 1) : 1,
      roomCode: this.matchConfig.roomCode,
      isOffline: !this.matchConfig.online,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onOrientationChange);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);

    this.sound.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
