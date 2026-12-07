import * as THREE from "three";
import { Assets } from "./assets";
import { Vfx } from "./vfx";
import {
  activeMission,
  BODIES,
  bodyOffset,
  DEEP_IDS,
  deepOffset,
  cruiseMultiplier,
  DESTS,
  gateShip,
  isShipUnlocked,
  km,
  MISSIONS,
  mps,
  refuelCost,
  SHIPS,
  shipStats,
  upgradeCost,
  type BodyId,
  type DestId,
  type MissionDef,
  type ShipId,
  type Upgrade,
} from "./catalog";
import { AudioBus } from "./audio";
import { Input } from "./input";
import {
  bodyTexture,
  buildAstronaut,
  buildAtmosphere,
  buildShip,
  buildSpaceport,
  buildStars,
  buildGalaxy,
  CHART_GALAXY,
  CHART_ZOOM_MAX,
  buildSun,
  buildTerrain,
  type AstronautRig,
  type ShipRig,
  type Terrain,
} from "./models";
import { haptic, setHapticsEnabled } from "./haptics";
import { LANDING_CFG, gradeLanding, rateLanding, updateBest, type LandingResult } from "./landing";
import { shareResult, shareText } from "./share";
import { ContractManager } from "./contracts/manager";
import type { ContractResult, ContractsSnap, SpotView, WorldProbe } from "./contracts/types";
import { KIND_LABEL, PLANETS, ZONE_COLORS, type ZoneDef, type ZoneKind } from "./planets";
import { buyAndEquip, cleanLook, lookCost, lookOf, paintById, stickerById, type ShipLook } from "./cosmetics"; // looks-v1
import { defaultSave, keepPaid, loadSave, writeSave, type AgeGroup, type Quality, type SaveData, type Settings } from "./save";
import { billing, type Paid } from "./billing"; // store-v1 / billing-v1
import { adsRemoved, buyShipWithNova, grantProduct, PRODUCT, storeAllowed } from "./store"; // store-v1
import { TERMS_VERSION } from "./terms"; // welcome-gate-v1
import { onMissionEnd } from "./ads"; // admob-v1
import { plan as apPlan, type ApBody, type ApPhase, type V3 } from "./autopilot"; // autopilot-v1

/** cinema-v1: seconds the dolly zoom takes. */
const CIN_DOLLY_TIME = 4.2;

export type Screen = "menu" | "garage" | "missions" | "solar" | "settings" | "credits" | "play" | "pause" | "store";
export type Phase =
  | "pad"
  | "cockpit"
  | "countdown"
  | "liftoff"
  | "flight"
  | "surface"
  | "surfaceCockpit"
  | "surfaceCountdown"
  | "surfaceLiftoff"
  | "eva";
export type CamMode = "chase" | "cockpit";

export type Modal = { title: string; text: string; reward: number; kicker?: string };

export type Snap = {
  screen: Screen;
  fault: string | null;
  credits: number;
  started: boolean;
  phase: Phase;
  prompt: string | null;
  toast: string | null;
  selected: ShipId;
  inspect: ShipId;
  owned: ShipId[];
  done: string[];
  upgrades: SaveData["upgrades"];
  destination: DestId;
  chartFocus: DestId;
  chartSun: boolean;
  settings: Settings;
  confirmNew: boolean;
  /** welcome-gate-v1: true jab tak player age bata kar terms accept na kare. */
  gate: boolean;
  ageGroup: AgeGroup | null;
  /** store-v1 */
  store: {
    allowed: boolean;
    nova: number;
    ent: string[];
    adsRemoved: boolean;
    /** Jis product ki payment chal rahi hai (button par "..." dikhane ke liye). */
    busy: string | null;
    prices: Record<string, string>;
    mode: "test" | "play";
    /** Store se mile ships (bik nahi sakte). */
    paid: ShipId[];
  };
  /** looks-v1: what the inspected ship wears now (shown), what it has saved, and the Nova still to pay for shown. */
  looks: { shown: ShipLook; saved: ShipLook; cost: number; owned: string[] };
  confirmReset: boolean;
  modal: Modal | null;
  countdown: number | null;
  checks: { fuel: boolean; eng: boolean; nav: boolean };
  fuel: number;
  fuelMax: number;
  life: number;
  ox: number;
  altitude: number;
  speed: number;
  climb: number;
  throttle: number;
  destDist: number;
  objective: string;
  detail: string;
  envelope: boolean;
  rangeLocked: boolean;
  braking: boolean;
  assistActive: boolean;
  hints: string[];
  cam: CamMode;
  /** cinema-v1: director/photo mode is on (sim frozen, HUD hidden). */
  cinema: boolean;
  /** cinema-v1: travel mode (sim keeps flying on autopilot, camera is cinematic). */
  cinemaLive: boolean;
  flash: number;
  sampleCount: number;
  shipDist: number;
  docked: boolean;
  refuelPrice: number;
  body: BodyId;
  freeCam: boolean;
  atmo: { name: string; label: string; depth: number; tint: string } | null;
  /** contracts-v1 */
  contracts: ContractsSnap;
  /** landing-stars-v1: result of the last touchdown (stars, numbers, bonus, best), null once dismissed. */
  landing: LandingResult | null;
  /** admob-v1: rewarded-ad bonus for the current contract result (50% of the reward), null when there is none. */
  adBonus: { amount: number; claimed: boolean } | null;
  /** autopilot-v1: current autopilot phase, null when the pilot flies. */
  autopilot: ApPhase | null;
  /** minimap-v1: where the ship is, in words (Solar chart only). */
  shipWhere: string;
  /** eva-v1: spacewalk readouts, null outside EVA. */
  eva: {
    range: number;
    drain: number;
    safe: number;
    max: number;
    arrow: number;
    holding: boolean;
    hold: number;
    atAirlock: boolean;
  } | null;
  zones: {
    found: number;
    total: number;
    scanIn: number;
    target: { name: string; kind: ZoneKind; dist: number; angle: number; near: boolean; inside: boolean } | null;
  } | null;
};

type LandingZone = { i: number; z: ZoneDef; arc: number; inside: boolean };

/** minimap-v1: top-down (x / z) data for the corner map. */
export type MiniMapData = {
  sx: number;
  sz: number;
  hx: number;
  hz: number;
  tx: number;
  tz: number;
  tdist: number;
  bodies: { id: string; x: number; z: number; r: number; color: string }[];
  station: { x: number; z: number };
  sun: { x: number; z: number; r: number };
};

const PAD = new THREE.Vector3(0.2, 0.38, 0.9).normalize();
const FLIGHT_SCALE = 0.22;
// eva-v1: Vesper Station sits on the Earth-Moon line, so it is on the way to the Moon (range rating 80, see catalog DESTS).
const STATION_DIST = 75;
const EVA_SCALE = 0.16; // astronaut size in flight-scene units (the shuttle is scaled by FLIGHT_SCALE)
const EVA_START_RANGE = 9; // su from the station centre
const EVA_START_SPEED = 8;
const EVA_AIRLOCK = 2.2; // su from the shuttle
const EVA_RANGE_SAFE = 10; // oxygen drains 1x inside this distance from the shuttle ...
const EVA_RANGE_MAX = 20; // ... and 3x from here out (soft limit, no hard stop)
const EVA_REACH = 0.9; // hold-to-repair reach
const EVA_ACCEL = 3.2;
const EVA_MAX = 2.4;
const DEBRIS_PENALTY = 8; // seconds of oxygen
// Landing assist: active below this altitude while descending (see applyLandingAssist).
const ASSIST_ALT = 45; // easy-flight-v1: assist ab pehle shuru hota hai
const ASSIST_DESC_MIN = 1.8;
const ASSIST_DRIFT_MIN = 2.2;
// land-anywhere-v1: touchdown limits for any spot outside a marked zone (same as the easy zones).
const FREE_LAND = { maxDescent: 6, maxDrift: 4.8 };
// gas-easy-v1: gas giant (cloud deck) landing asaan. Narm limits, hard impact mushkil, aur neeche "cloud cushion"
// jo girti hui ship ko khud dheema karta hai (fuel nahi lagta), taake player bas nose up karke aaram se utar jaye.
const GAS_LAND = {
  maxDescent: 8, // soft touchdown limit (solid planets: 6)
  maxDrift: 6, // (solid: 4.8)
  crashDescent: 14, // hard impact sirf is se tez par (solid: 9)
  crashDrift: 11, // (solid: 8)
  cushionAlt: 14, // is altitude se neeche cloud cushion kaam karta hai
  cushionMin: 4, // cloud deck par max girne ki speed (maxDescent se kam, to touchdown hamesha narm)
  cushionSlope: 0.55, // upar jitna, utni zyada speed allowed
  driftMin: 3, // cloud deck par max sideways drift
  assistAlt: 25, // landing assist gas giant par is altitude se neeche (pehle 10 tha)
};
const BODY_IDS: BodyId[] = ["earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune"];
// upright-turn-v1: upright rocket = nose up (rotate -90deg about X); gravity turn tilts it about the WORLD X axis.
// arrow-pitch-v1: ship ab kabhi ulti nahi hoti. Up/Down arrow pitch is limit tak hi jata hai.
// sun-v1: Sun flight scene mein us taraf hai jidhar se roshni aa rahi hai (DirectionalLight 80,30,20). Sirf visual: gravity/landing nahi.
const SUN_DIR = new THREE.Vector3(80, 30, 20).normalize();
const SUN_DIST = 3500;
const SUN_RADIUS = 260;
// sun-hazard-v1: Sun ke paas garmi barhti hai (life support drain), aur ek "solar wall" andar jaane nahi deti.
const SUN_POS = SUN_DIR.clone().multiplyScalar(SUN_DIST);
const SUN_WARN = SUN_RADIUS * 3.6;
const SUN_WALL = SUN_RADIUS * 1.5;
const FLIGHT_PITCH_LIMIT = THREE.MathUtils.degToRad(75);
// arcade-flight-v1: ship ki raftar ki simt naak (nose) ki taraf mudti hai, is rate se (1/s). Zyada = tez mudna.
const ALIGN_RATE = 1.8;
// freecam-hold-v1: ungli hatane ke baad camera itne second wahin rehti hai, phir dheere se ship ke peeche wapas.
const FREE_CAM_HOLD = 8;
// autopilot-v1: naak ko target ki taraf mod'ne ki raftar (1/s), aur brake ki taqat.
const AP_TURN = 2.2;
const AP_BRAKE = 1.2;
const UPRIGHT_Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
const WORLD_X = new THREE.Vector3(1, 0, 0);

declare global {
  interface Window {
    __controlsTest?: {
      getYaw: () => number;
      getSpeed: () => number;
      setKeys?: (codes: string[]) => void;
      setSteer?: (v: number) => void;
      debugBoard?: () => void;
      debugLaunch?: () => void;
      debugNear?: (id: string) => void;
      debugState?: () => {
        phase: string;
        screen: string;
        view: string;
        ap: string | null;
        outOfRange: boolean;
        fuel: number;
        range: number;
        selected: string;
        dest: string;
        cinema: boolean;
        live: boolean;
        targetDist: number;
      };
    };
  }
}

// vfx-polish-v1: zameen ki dhool ka rang har body ke hisab se
const DUST: Record<string, THREE.Color> = {
  earth: new THREE.Color(0xb8a98c),
  moon: new THREE.Color(0x9b9b9e),
  mars: new THREE.Color(0xb5683c),
  jupiter: new THREE.Color(0xe2d3bb),
  saturn: new THREE.Color(0xe8dcb5),
  uranus: new THREE.Color(0xbfe6ea),
  neptune: new THREE.Color(0xa9c4ff),
};

type Puff = { mesh: THREE.Sprite; life: number; max: number; v: THREE.Vector3 };

export class Spacebound {
  readonly input = new Input();
  readonly audio = new AudioBus();

  private canvas: HTMLCanvasElement;
  private onChange: () => void;
  private dead = false;
  private raf = 0;
  private timer = new THREE.Timer();
  private renderer: THREE.WebGLRenderer;
  private camera = new THREE.PerspectiveCamera(62, 1, 0.08, 400);
  private assets: Assets;
  private save: SaveData;
  private fault: string | null = null;

  private screen: Screen = "menu";
  private phase: Phase = "pad";
  private camMode: CamMode = "chase";
  private view: "menu" | "garage" | "solar" | "pad" | "flight" | "surface" = "menu";
  // back-fix-v1: panel kahan se khola gaya (back ke liye)
  private backTo: Screen | null = null;
  private modalQ: Modal[] = [];
  // landing-stars-v1
  private landing: LandingResult | null = null;
  private adBonusFor: ContractResult | null = null; // admob-v1
  private landingT = 0;
  private landingId = 0;
  private toastText: string | null = null;
  private toastT = 0;
  private flash = 0;
  private confirmNew = false;
  private confirmReset = false;
  // store-v1
  private storeBusy: string | null = null;
  /** Store garage se khula ho to back par garage mein wapas (usi ship par). */
  private storeFromGarage: ShipId | null = null;
  private prices: Record<string, string> = {};
  private inspect: ShipId = "starter";
  /** looks-v1: a paint / sticker being tried on in the garage. Not saved until the player confirms. */
  private lookPreview: ShipLook | null = null;
  private chartFocus: DestId = "orbit";
  private checks = { fuel: false, eng: false, nav: false };
  private notifyNow = true;
  // ---- contracts-v1 ----------------------------------------------------------------
  private contracts: ContractManager = new ContractManager({
    ctx: () => ({ range: this.stats().range, ship: this.save.selected, campaignDone: this.save.done }),
    onObjective: (label) => {
      this.toast(`Objective complete: ${label}`);
      this.audio.beep(880, 0.1, "triangle", 0.05);
      haptic.success();
      this.persist(true);
    },
    onFinish: (r) => this.onContractFinish(r),
    onChange: () => {
      this.notifyNow = true;
    },
  });
  private probe: WorldProbe = {
    phase: "menu",
    flying: false,
    onFoot: false,
    speed: 0,
    distToDest: (d) => this.pos().distanceTo(this.targetPoint(this.v5, d)),
  };
  private markerGroup: THREE.Group | null = null;
  private markerKey = "";
  private hudAcc = 0;
  private reduce: boolean;

  private menuScene = new THREE.Scene();
  private garageScene = new THREE.Scene();
  private solarScene = new THREE.Scene();
  private padScene = new THREE.Scene();
  private flightScene = new THREE.Scene();
  private surfaceScene: THREE.Scene | null = null;
  private activeScene: THREE.Scene = this.menuScene;

  private astro: AstronautRig;
  private menuRig: ShipRig | null = null;
  private garageRig: ShipRig | null = null;
  private padRig: ShipRig | null = null;
  private flightRig: ShipRig | null = null;
  private surfaceRig: ShipRig | null = null;
  private terrain: Terrain | null = null;
  private surfaceBody: BodyId = "moon";
  private garageYaw = 0.6;
  private garageDist = 11;
  private solarYaw = 0.4;
  private solarPitch = 0.35;
  private solarDist = 36;
  private framedFocus: DestId | null = null; // deep-galaxy-v1: chart focus the camera was last framed for
  private menuT = 0;
  private solarMeshes: THREE.Object3D[] = [];
  // minimap-v1: Solar chart par "aap yahan hain" marker
  private solarShip: THREE.Group | null = null;
  // solar-sun-v1: chart mein Sun bhi chunna ja sakta hai (destination nahi, sirf info card)
  private solarSun: THREE.Object3D | null = null;
  private solarSunGroup: THREE.Object3D | null = null;
  private chartSun = false;
  private focusRing: THREE.Mesh;

  private bodyPos = new Map<BodyId, THREE.Vector3>();
  private beacons = new Map<string, THREE.Vector3>();
  private flightStars: THREE.Points | null = null; // deep-space-v1: follows the ship, so the sky never runs out far from Earth
  private station = new THREE.Vector3();
  private heat: THREE.Mesh;
  private puffGroup = new THREE.Group();
  private puffs: Puff[] = [];
  private lamp: THREE.SpotLight;

  private fuel = 100;
  private life = 600;
  private ox = 100;
  private throttle = 0;
  private bank = 0;
  private sunHeat = 0;
  private sunToastT = 0;
  private sunKill = false;
  private sUp = new THREE.Vector3();
  private sFwd = new THREE.Vector3();
  private sSide = new THREE.Vector3();
  private sHead = new THREE.Vector3();
  private sQ = new THREE.Quaternion();
  private sRoll = new THREE.Quaternion();
  private count = 0;
  private lastBeep = 99;
  private liftY = 0;
  private liftV = 0;
  private sinceLaunch = 0;
  private orbitHold = 0;
  /** playtest-v1: pichle bounce ki speed. Bounce ke baad wali landing isi speed se grade hoti hai (warna bounce = S grade). */
  private bounceDescent = 0;
  private orbitPaid = false;
  private stationPaid = false;
  private inside = new Set<string>();
  private flyPaid = new Set<string>();
  private replayAt = new Map<string, number>();
  private rangeLockToast = false;
  private walker = { x: 9, y: 0, z: 7, yaw: 0.8, vy: 0, speed: 0, pitch: 0.32, grounded: true, phase: 0 };
  private jumpHeld = false;
  private prevE = false;
  private prevC = false;
  private prevV = false;
  private prevP = false;
  // autopilot-v1
  private ap: { phase: ApPhase } | null = null;
  private apBodies: ApBody[] = [];
  private alignV = new THREE.Vector3();
  private apFwd = new THREE.Vector3();
  private apUp = new THREE.Vector3();
  private apX = new THREE.Vector3();
  private apY = new THREE.Vector3();
  private apT = new THREE.Vector3();
  private apBasis = new THREE.Matrix4();
  private apQ = new THREE.Quaternion();
  private prevEsc = false;
  private prevG = false;
  private footT = 0;
  private screenT = 0;
  private saveT = 0;
  // cinema-v1: director mode state (orbit around the subject, optional dolly zoom)
  private cinema = false;
  private cinLive = false;
  private cinApWasOn = false;
  private cinYaw = 0.6;
  private cinPitch = 0.22;
  private cinDist = 10;
  private cinRay = new THREE.Raycaster();
  private stationGroup: THREE.Group | null = null;
  private cinAuto = true;
  private cinDolly = 0;
  private cinFov = 62;
  private cinSubject = new THREE.Vector3();
  private camDist = 6.2;
  private lookX = 0;
  private lookY = 0;
  private shipHalfX = 1.6;
  private shipHalfZ = 2.4;
  yaw = 0;
  speedAbs = 0;

  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  private v5 = new THREE.Vector3();
  private basis = new THREE.Matrix4();
  private assistActive = false;
  private steerSm = 0; // easy-flight-v1
  private pitchSm = 0;
  // free-cam-v1
  private fcYaw = 0;
  private fcPitch = 0;
  private fcZoom = 1;
  private fcHold = 0;
  private look = { dx: 0, dy: 0, zoom: 0, active: false, reset: false };
  /** freecam-hold-v1: double tap se camera tezi se wapas peeche aa rahi hai. */
  private fcSnap = false;
  private frameWheel = 0;
  // planet-zones-v1
  private zoneNs = new Map<BodyId, THREE.Vector3[]>();
  private zoneRings: { body: BodyId; idx: number; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
  private zA = new THREE.Vector3();
  private zB = new THREE.Vector3();
  private atmoBody: BodyId | null = null;
  private atmoDepth = 0;
  private atmoAud = 0;
  private scanT = 2;
  private scanCool = 0;
  private landedZone = 0;
  // land-anywhere-v1: exact touchdown direction (unit vector from the planet centre), used for the next liftoff.
  private landed: { body: BodyId; n: THREE.Vector3 } | null = null;
  private prevR = false;
  private aUp = new THREE.Vector3();
  private aFwd = new THREE.Vector3();
  private aSide = new THREE.Vector3();
  private aHoriz = new THREE.Vector3();
  private aQ = new THREE.Quaternion();
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private clockMouse = { x: 0, y: 0 };
  private onPointer: () => void;
  private onResize: () => void;
  private onVis: () => void;

  constructor(canvas: HTMLCanvasElement, onChange: () => void) {
    this.canvas = canvas;
    this.onChange = onChange;
    this.reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.save = loadSave();
    this.contracts.bind(this.save.contracts);
    this.inspect = this.save.selected;
    setTimeout(() => void this.recoverPurchases(), 1500); // billing-v1: adhoori purchases (thoda ruk kar, pehle game khul jaye)
    this.chartFocus = this.save.destination;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: this.save.settings.quality !== "low",
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.save.settings.quality !== "low";
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x07090d, 1);
    if (!this.renderer.getContext()) {
      this.fault = "WebGL is unavailable in this browser.";
    }
    this.assets = new Assets();
    this.audio.setVolume(this.save.settings.volume);
    this.audio.setMuted(this.save.settings.muted);
    this.audio.setAmbient(this.save.settings.ambient);
    setHapticsEnabled(this.save.settings.haptics);
    this.astro = buildAstronaut(this.assets);
    this.lamp = new THREE.SpotLight(0xdde7ff, 0, 16, 0.55, 0.45, 1);
    this.lamp.position.set(0, 1.55, 0.2);
    this.astro.group.add(this.lamp);
    this.lamp.target.position.set(0, 1.1, 3);
    this.astro.group.add(this.lamp.target);
    this.heat = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 18, 12),
      new THREE.MeshBasicMaterial({
        color: 0xff5a2a,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.BackSide,
      }),
    );
    this.focusRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.03, 8, 32),
      new THREE.MeshBasicMaterial({ color: 0xe8893a }),
    );
    this.focusRing.rotation.x = Math.PI / 2;
    this.initPuffs();
    this.vfx = new Vfx(this.assets.puff, this.save.settings.quality);
    this.cacheBodies();
    this.buildMenu();
    this.buildGarage();
    this.buildSolar();
    this.buildPad();
    this.buildFlight();
    this.input.attach(canvas);
    this.onPointer = () => this.audio.unlock();
    this.onResize = () => this.resize();
    this.onVis = () => {
      if (document.hidden) this.audio.suspend();
      else this.audio.resume();
    };
    window.addEventListener("pointerdown", this.onPointer);
    window.addEventListener("resize", this.onResize);
    document.addEventListener("visibilitychange", this.onVis);
    this.resize();
    this.applyQuality();
    this.useScene(this.menuScene, "menu");
    this.installProbe();
    this.timer.update();
    this.raf = requestAnimationFrame(this.loop);
    this.notifyNow = true;
  }

  dispose(): void {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.input.detach();
    this.input.exitLock();
    window.removeEventListener("pointerdown", this.onPointer);
    window.removeEventListener("resize", this.onResize);
    document.removeEventListener("visibilitychange", this.onVis);
    this.audio.dispose();
    for (const s of [this.menuScene, this.garageScene, this.solarScene, this.padScene, this.flightScene, this.surfaceScene]) {
      if (s) this.disposeScene(s);
    }
    for (const p of this.puffs) (p.mesh.material as THREE.Material).dispose();
    this.vfx.destroy(); // vfx-polish-v1
    (this.heat.material as THREE.Material).dispose();
    this.heat.geometry.dispose();
    this.assets.dispose();
    this.renderer.dispose();
    if (window.__controlsTest) delete window.__controlsTest;
  }

  /** welcome-gate-v1: age group sirf ek baar set hota hai (wapas ja kar badal nahi sakte). */
  setAgeGroup(g: AgeGroup): void {
    if (this.save.profile.ageGroup) return;
    this.save.profile.ageGroup = g;
    this.persist(true);
    this.notifyNow = true;
  }

  acceptTerms(): void {
    if (!this.save.profile.ageGroup) return;
    this.save.profile.termsVersion = TERMS_VERSION;
    this.save.profile.acceptedAt = Date.now();
    this.persist(true);
    this.notifyNow = true;
  }

  getSnap(): Snap {
    const stats = this.stats();
    const mission = activeMission(this.save.done);
    const missing = Math.max(0, stats.fuel - this.fuel);
    const docked = this.phase !== "flight" && this.phase !== "liftoff";
    return {
      screen: this.screen,
      fault: this.fault,
      credits: this.save.credits,
      started: this.save.started,
      phase: this.phase,
      prompt: this.prompt(),
      toast: this.toastText,
      selected: this.save.selected,
      inspect: this.inspect,
      owned: this.save.owned,
      done: this.save.done,
      upgrades: this.save.upgrades,
      destination: this.save.destination,
      chartFocus: this.chartFocus,
      chartSun: this.chartSun,
      settings: this.save.settings,
      confirmNew: this.confirmNew,
      gate: this.save.profile.termsVersion < TERMS_VERSION,
      ageGroup: this.save.profile.ageGroup,
      store: {
        allowed: storeAllowed(this.save),
        nova: this.save.nova,
        ent: this.save.ent,
        adsRemoved: adsRemoved(this.save),
        busy: this.storeBusy,
        prices: this.prices,
        mode: billing.mode,
        paid: this.save.paidShips,
      },
      looks: {
        shown: this.lookFor(this.inspect, true),
        saved: this.lookFor(this.inspect),
        cost: lookCost(this.save, this.lookFor(this.inspect, true)),
        owned: this.save.cosmetics,
      },
      confirmReset: this.confirmReset,
      modal: this.modalQ[0] ?? null,
      countdown:
        this.phase === "countdown" || this.phase === "surfaceCountdown" ? Math.max(0, Math.ceil(this.count)) : null,
      checks: this.checks,
      fuel: this.fuel,
      fuelMax: stats.fuel,
      life: this.life,
      ox: this.ox,
      // playtest-v1: liftoff ke waqt liftY scene ka unit hai; flight ke unit mein badlo, warna ALT 3,500 km dikha kar 96 km par gir jaata tha
      altitude: this.phase === "flight" ? this.altitude() : this.liftY * this.liftToFlight(),
      speed:
        this.phase === "flight"
          ? this.velLen()
          : this.liftToFlight() !== 1
            ? Math.abs(this.liftV) * this.liftToFlight()
            : Math.abs(this.walker.speed),
      climb: this.phase === "flight" ? this.climbRate() : this.liftV * this.liftToFlight(),
      throttle: this.throttle,
      destDist: this.phase === "flight" ? this.pos().distanceTo(this.targetPoint(this.v5)) : 0,
      objective: mission ? mission.name : "Catalog complete",
      detail: this.detail(mission),
      envelope: this.inEnvelope(),
      rangeLocked: this.outOfRange(),
      braking: this.phase === "flight" && this.velLen() > this.speedCap() * 1.08,
      assistActive: this.phase === "flight" && this.assistActive,
      hints: this.save.hints,
      cam: this.camMode,
      cinema: this.cinema,
      cinemaLive: this.cinLive,
      flash: this.flash,
      sampleCount: this.save.samples[this.surfaceBody] ?? 0,
      shipDist: this.shipDistance(),
      docked,
      refuelPrice: refuelCost(missing, this.phase.startsWith("surface")),
      body: this.phase.startsWith("surface") ? this.surfaceBody : this.dominant(),
      freeCam:
        this.phase === "flight" &&
        this.camMode === "chase" &&
        (this.look.active || Math.abs(this.fcYaw) + Math.abs(this.fcPitch) + Math.abs(this.fcZoom - 1) > 0.05),
      atmo:
        this.phase === "flight" && this.atmoBody
          ? {
              name: BODIES[this.atmoBody].name,
              label: PLANETS[this.atmoBody].label,
              depth: this.atmoDepth,
              tint: PLANETS[this.atmoBody].tint,
            }
          : null,
      zones: this.zoneSnap(),
      contracts: this.contractsSnap(),
      landing: this.landing,
      adBonus: this.adBonusView(),
      eva: this.evaSnap(),
      autopilot: this.ap ? this.ap.phase : null,
      shipWhere: this.screen === "solar" ? this.shipWhere() : "",
    };
  }

  requestNew(): void {
    this.audio.unlock();
    if (this.save.started) {
      this.confirmNew = true;
      this.notifyNow = true;
      return;
    }
    this.newGame();
  }

  cancelNew(): void {
    this.confirmNew = false;
    this.notifyNow = true;
  }

  newGame(): void {
    const settings = { ...this.save.settings };
    const hints = [...this.save.hints];
    const profile = { ...this.save.profile }; // welcome-gate-v1: new game par age/terms dobara na puchho
    const old = this.save;
    this.save = defaultSave();
    keepPaid(old, this.save); // store-v1: khareedi hui cheezein new game mein bhi
    this.save.settings = settings;
    this.save.hints = hints;
    this.save.profile = profile;
    this.save.started = true;
    this.contracts.bind(this.save.contracts);
    this.confirmNew = false;
    this.modalQ = [];
    this.landed = null;
    this.inspect = "starter";
    this.syncRuntimeFromShip(true);
    this.enterPad();
    this.screen = "play";
    this.toast("Walk to the hatch and press E.");
    this.persist(true);
    this.notifyNow = true;
  }

  continueGame(): void {
    this.audio.unlock();
    if (!this.save.started) {
      this.newGame();
      return;
    }
    this.confirmNew = false;
    const resume = this.save.resume;
    this.syncRuntimeFromShip(false);
    if (!resume || resume.view === "pad") this.enterPad();
    else if (resume.view === "surface") {
      this.fuel = resume.fuel;
      this.life = resume.life;
      this.ox = resume.ox;
      this.enterSurface(resume.body, false);
      this.landedZone = resume.zi ?? 0;
      this.walker.x = resume.wx;
      this.walker.z = resume.wz;
      this.walker.yaw = resume.yaw;
    } else {
      // bugfix-v1: EVA ke beech Main menu → Continue: astronaut aur debris flight scene mein reh jate the.
      // Airlock jaisa hi: EVA band karo aur contract ko "evaEnded" batao.
      if (this.phase === "eva") {
        this.cleanupEva();
        this.contracts.handle({ type: "evaEnded" });
      }
      this.fuel = resume.fuel;
      this.life = resume.life;
      this.pos().fromArray(resume.pos);
      this.flightVel().fromArray(resume.vel);
      this.ensureFlightRig().group.quaternion.fromArray(resume.quat);
      this.phase = "flight";
      this.camMode = "chase";
      this.screen = "play";
      this.useScene(this.flightScene, "flight");
      this.attachPuffs(this.flightScene);
    }
    this.screen = "play";
    this.notifyNow = true;
  }

  open(screen: Screen): void {
    this.audio.ui();
    this.confirmNew = false;
    this.confirmReset = false;
    if (screen === "store" && !storeAllowed(this.save)) return; // store-v1: 13 se chhote players ke liye nahi
    if (screen === "store") this.storeFromGarage = this.screen === "garage" ? this.inspect : null;
    if (screen === "garage" || screen === "solar" || screen === "missions" || screen === "settings" || screen === "credits" || screen === "store") {
      if (this.screen === "menu" || this.screen === "pause" || this.screen === "play") this.backTo = this.screen;
    }
    if (screen === "menu") {
      this.screen = "menu";
      this.input.exitLock();
      this.captureResume();
      this.persist(true);
      this.useScene(this.menuScene, "menu");
    } else if (screen === "garage") {
      this.inspect = this.save.selected;
      this.lookPreview = null;
      this.mountGarage();
      this.screen = "garage";
      this.useScene(this.garageScene, "garage");
    } else if (screen === "solar") {
      this.chartFocus = this.save.destination;
      this.chartSun = false;
      this.screen = "solar";
      this.useScene(this.solarScene, "solar");
    } else if (screen === "missions" || screen === "settings" || screen === "credits" || screen === "store") {
      if (screen === "store") void this.loadPrices();
      this.screen = screen;
      if (this.view === "flight" || this.view === "pad" || this.view === "surface") {
        /* keep the world behind the panel */
      } else this.useScene(this.menuScene, "menu");
    } else if (screen === "play") {
      this.resumePlay();
      return;
    } else if (screen === "pause") {
      this.pause();
      return;
    }
    this.notifyNow = true;
  }

  back(): void {
    this.audio.ui();
    if (this.screen === "store" && this.storeFromGarage) {
      // store-v1: garage se aaye the: wapas garage, usi ship par
      const ship = this.storeFromGarage;
      this.storeFromGarage = null;
      this.open("garage");
      this.inspect = ship;
      this.mountGarage();
      this.notifyNow = true;
      return;
    }
    const to = this.backTo;
    this.backTo = null;
    if (to === "menu") {
      this.open("menu");
      return;
    }
    if (to === "pause") {
      this.resumePlay();
      this.screen = "pause";
      this.notifyNow = true;
      return;
    }
    if (this.save.started && (this.phase === "flight" || this.phase === "eva" || this.phase.startsWith("surface") || this.phase === "pad" || this.phase === "cockpit")) {
      this.resumePlay();
      return;
    }
    this.open("menu");
  }

  resumePlay(): void {
    this.screen = "play";
    this.input.exitLock();
    if (this.phase === "flight" || this.phase === "eva") this.useScene(this.flightScene, "flight");
    else if (this.phase.startsWith("surface")) this.useScene(this.surfaceScene ?? this.padScene, "surface");
    else this.useScene(this.padScene, "pad");
    this.notifyNow = true;
  }

  pause(): void {
    if (this.screen !== "play") return;
    this.screen = "pause";
    this.input.exitLock();
    this.captureResume();
    this.persist(true);
    this.notifyNow = true;
  }

  ackModal(): void {
    this.audio.ui();
    this.modalQ.shift();
    this.notifyNow = true;
  }

  requestReset(): void {
    this.confirmReset = true;
    this.notifyNow = true;
  }

  cancelReset(): void {
    this.confirmReset = false;
    this.notifyNow = true;
  }

  resetProgress(): void {
    const settings = { ...this.save.settings };
    const hints = [...this.save.hints];
    const profile = { ...this.save.profile };
    const old = this.save;
    this.save = defaultSave();
    keepPaid(old, this.save); // store-v1: reset sirf game progress mitata hai, khareedi hui cheezein nahi
    this.save.settings = settings;
    this.save.hints = hints;
    this.save.profile = profile;
    this.contracts.bind(this.save.contracts);
    this.confirmReset = false;
    this.modalQ = [];
    this.syncRuntimeFromShip(true);
    this.screen = "menu";
    this.useScene(this.menuScene, "menu");
    this.persist(true);
    this.toast("Progress cleared.");
    this.notifyNow = true;
  }

  // ---------- store-v1 ----------

  private async loadPrices(): Promise<void> {
    if (Object.keys(this.prices).length) return;
    try {
      this.prices = await billing.prices();
      this.notifyNow = true;
    } catch {
      /* qeematein na milein to card par USD wali dikhegi */
    }
  }

  /**
   * billing-v1: Google ki confirmed purchase player ko do. Pehle item SAVE, phir Google ko finish.
   * Ek order ID do dafa aaye (listener + recovery) to grantProduct dobara kuch nahi deta, finish phir bhi chalta hai.
   */
  private async deliver(p: Paid, restoring = false): Promise<string | null> {
    const text = grantProduct(this.save, p.productId, p.orderId, restoring);
    this.persist(true);
    try {
      await billing.finish(p);
    } catch {
      /* agli game start par unfinished() se dobara finish hoga */
    }
    this.notifyNow = true;
    return text;
  }

  /** billing-v1: game start par adhoori purchases (crash, pending payment) poori karo. Engine banne ke baad ek dafa. */
  private async recoverPurchases(): Promise<void> {
    if (billing.mode !== "play") return;
    billing.onPurchase((p) => {
      void this.deliver(p).then((t) => {
        if (t) {
          haptic.success();
          this.toast(t);
        }
      });
    });
    try {
      const open = await billing.unfinished();
      const lines: string[] = [];
      for (const p of open) {
        const t = await this.deliver(p);
        if (t) lines.push(t);
      }
      if (lines.length) this.toast(lines.join(" "));
    } catch {
      /* Play abhi nahi mila (offline): agli dafa */
    }
  }

  /** Asli paise wala product (Nova pack ya deal) khareedo. */
  async storeBuy(productId: string): Promise<void> {
    const p = PRODUCT[productId];
    if (!p || this.storeBusy || !storeAllowed(this.save)) return;
    if (!p.consumable && this.save.ent.includes(p.id)) {
      this.toast("You already own this.");
      return;
    }
    this.audio.ui();
    this.storeBusy = productId;
    this.notifyNow = true;
    try {
      const r = await billing.buy(productId);
      if (r.status === "ok") {
        const text = await this.deliver(r.purchase);
        haptic.success();
        this.toast(text ?? "Purchase complete.");
      } else if (r.status === "pending") {
        this.toast("Payment pending. Your item arrives as soon as Google Play confirms it.");
      } else if (r.status === "owned") {
        this.storeBusy = null;
        await this.restorePurchases();
        return;
      } else if (r.status === "error") {
        this.toast(r.message);
      }
    } catch {
      this.toast("Purchase failed. Please try again.");
    } finally {
      this.storeBusy = null;
      this.notifyNow = true;
    }
  }

  /** Nova kharch karke ship (exclusive ya "Unlock now"). */
  buyShipNova(id: ShipId): void {
    this.audio.ui();
    if (!storeAllowed(this.save)) return;
    const r = buyShipWithNova(this.save, id);
    this.toast(r.text);
    if (r.ok) {
      haptic.success();
      this.persist(true);
    }
    this.notifyNow = true;
  }

  /** Reinstall ke baad ek-dafa wale purchases Google se wapas lo. */
  async restorePurchases(): Promise<void> {
    if (this.storeBusy) return;
    this.storeBusy = "restore";
    this.notifyNow = true;
    try {
      const owned = await billing.restore();
      const lines: string[] = [];
      for (const o of owned) {
        const t = await this.deliver(o, true);
        if (t) lines.push(t);
      }
      this.persist(true);
      this.toast(lines.length ? lines.join(" ") : "Nothing new to restore.");
    } catch {
      this.toast("Could not reach Google Play. Try again later.");
    } finally {
      this.storeBusy = null;
      this.notifyNow = true;
    }
  }

  // ---------- looks-v1: ship paint and stickers ----------

  /** What a ship wears. In the garage the inspected ship shows the preview, if there is one. */
  private lookFor(id: ShipId, preview = false): ShipLook {
    if (preview && this.lookPreview && id === this.inspect) return this.lookPreview;
    return lookOf(this.save, id);
  }

  /** Changes when the look changes, so the flight model is rebuilt. */
  private rigKey(id: ShipId): string {
    const l = lookOf(this.save, id);
    return `${id}:${l.paint}:${l.sticker}`;
  }

  /** Try a paint and / or sticker on the ship in the garage. Nothing is bought or saved yet. */
  previewLook(patch: Partial<ShipLook>): void {
    if (this.screen !== "garage" || !this.save.owned.includes(this.inspect) || !storeAllowed(this.save)) return;
    this.audio.ui();
    const base = this.lookPreview ?? lookOf(this.save, this.inspect);
    const next = cleanLook({
      paint: patch.paint && paintById(patch.paint) ? patch.paint : base.paint,
      sticker: patch.sticker && stickerById(patch.sticker) ? patch.sticker : base.sticker,
    });
    this.lookPreview = next;
    this.mountGarage();
    this.notifyNow = true;
  }

  /** Buy what is missing with Nova (if anything) and put the previewed look on the ship. */
  confirmLook(): void {
    if (!this.lookPreview || !storeAllowed(this.save)) return;
    this.audio.ui();
    const id = this.inspect;
    const r = buyAndEquip(this.save, id, this.lookPreview);
    this.toast(r.text);
    if (r.ok) {
      haptic.success();
      this.lookPreview = null;
      this.persist(true);
      if (id === this.save.selected) {
        this.mountPadShip();
        this.mountMenuShip();
      }
      this.mountGarage();
    }
    this.notifyNow = true;
  }

  /** Back to the saved look. */
  cancelLook(): void {
    if (!this.lookPreview) return;
    this.audio.ui();
    this.lookPreview = null;
    this.mountGarage();
    this.notifyNow = true;
  }

  setInspect(id: ShipId): void {
    this.inspect = id;
    this.lookPreview = null;
    this.mountGarage();
    this.notifyNow = true;
  }

  buy(id: ShipId): void {
    this.audio.ui();
    const ship = SHIPS[id];
    if (ship.premium) {
      this.toast(`${ship.name} is a Store exclusive.`);
      return;
    }
    if (!isShipUnlocked(this.save.done, ship)) {
      const mission = MISSIONS.find((m) => m.id === ship.unlock);
      this.toast(mission ? `Locked until you complete ${mission.name}.` : "Locked.");
      return;
    }
    if (this.save.owned.includes(id)) {
      this.toast("Already in the hangar.");
      return;
    }
    if (this.save.credits < ship.price) {
      this.toast(`Need ${ship.price - this.save.credits} more credits.`);
      return;
    }
    this.save.credits -= ship.price;
    this.save.owned.push(id);
    this.save.fuel[id] = shipStats(id, this.save.upgrades[id]).fuel;
    this.toast(`${ship.name} is yours.`);
    this.persist(true);
    this.notifyNow = true;
  }

  sell(id: ShipId): void {
    this.audio.ui();
    if (!this.save.owned.includes(id)) return;
    if (id === this.save.selected) {
      this.toast("Select another ship before selling this one.");
      return;
    }
    if (this.save.owned.length < 2) {
      this.toast("You can't sell your only spacecraft.");
      return;
    }
    if (this.save.paidShips.includes(id)) {
      this.toast("Ships from the Store can't be sold."); // store-v1
      return;
    }
    const pay = Math.round(SHIPS[id].price * 0.5);
    this.save.owned = this.save.owned.filter((s) => s !== id);
    this.save.credits += pay;
    this.toast(`Sold for ${pay} credits.`);
    this.persist(true);
    this.notifyNow = true;
  }

  selectShip(id: ShipId): void {
    this.audio.ui();
    if (!this.save.owned.includes(id)) {
      this.toast("Buy it before selecting it.");
      return;
    }
    // bugfix-v1: EVA bhi space mein hai. Pehle "eva" yahan nahi tha, to Main menu → Garage se EVA ke beech ship badal jata tha.
    if (this.phase === "flight" || this.phase === "eva" || this.phase.startsWith("surface")) {
      this.toast("Land at Northline before changing spacecraft.");
      return;
    }
    this.parkFuel();
    this.save.selected = id;
    this.inspect = id;
    this.syncRuntimeFromShip(false);
    this.mountPadShip();
    this.mountMenuShip();
    this.mountGarage();
    this.toast(`${SHIPS[id].name} is on the pad.`);
    this.persist(true);
    this.notifyNow = true;
  }

  upgrade(slot: keyof Upgrade): void {
    this.audio.ui();
    const id = this.inspect;
    if (!this.save.owned.includes(id)) {
      this.toast("Own this ship before upgrading it.");
      return;
    }
    const level = this.save.upgrades[id][slot];
    if (level >= 3) {
      this.toast("That system is maxed.");
      return;
    }
    const cost = upgradeCost(id, level);
    if (this.save.credits < cost) {
      this.toast(`Upgrade costs ${cost} credits.`);
      return;
    }
    this.save.credits -= cost;
    this.save.upgrades[id][slot] += 1;
    if (id === this.save.selected) this.life = Math.min(this.stats().life, this.life);
    this.toast("Upgrade installed.");
    this.persist(true);
    this.notifyNow = true;
  }

  // ---------- autopilot-v1 ----------

  /** AUTO button / P key. */
  toggleAutopilot(): void {
    this.audio.ui();
    if (this.ap) {
      this.stopAutopilot("Autopilot off. You have control.");
      return;
    }
    if (this.phase !== "flight") {
      this.toast("Autopilot works in flight.");
      return;
    }
    if (this.outOfRange()) {
      this.toast("Beyond certified range. Abort to Earth orbit first.");
      return;
    }
    if (this.fuel <= 0) {
      this.toast("Tanks are empty.");
      return;
    }
    const tg = this.apTarget();
    if (this.flightPos.distanceTo(tg.t) <= tg.arrive) {
      this.toast(tg.done);
      return;
    }
    this.ap = { phase: "cruise" };
    haptic.tap();
    this.toast(`Autopilot on: flying to ${DESTS[this.save.destination].name}. Touch any control to take over.`);
    this.notifyNow = true;
  }

  private stopAutopilot(msg: string | null): void {
    if (!this.ap) return;
    this.ap = null;
    if (msg) this.toast(msg);
    this.notifyNow = true;
  }

  /** Where the autopilot flies for the current nav target, and what it says when it gets there. */
  private apTarget(): { t: THREE.Vector3; arrive: number; body: BodyId | null; floor: number; done: string } {
    const dest = this.save.destination;
    const t = this.apT;
    const er = BODIES.earth.radius;
    // cinema-v1: stop a bit further out — the old 5 su put the tiny flight-scale ship inside the hull.
    if (dest === "station") return { t: t.copy(this.station), arrive: 8, body: null, floor: 0, done: "Autopilot: Vesper Station reached. You have control." };
    if (dest === "orbit") return { t: t.copy(PAD).multiplyScalar(er + 10), arrive: 4, body: "earth", floor: 6, done: "Autopilot: in Earth orbit. You have control." };
    if (dest === "earth") return { t: t.copy(PAD).multiplyScalar(er + 12), arrive: 5, body: "earth", floor: 7, done: "Autopilot: over Northline. Ease down to land." };
    const id = dest as BodyId;
    const beacon = this.beacons.get(dest);
    if (!(id in BODIES)) return { t: t.copy(beacon ?? this.v5.set(0, 0, 0)), arrive: 5, body: null, floor: 0, done: `Autopilot: ${DESTS[dest].name} reached. You have control.` };
    const def = BODIES[id];
    if (def.gas) return { t: t.copy(beacon!), arrive: 4, body: id, floor: 5, done: `Autopilot: ${def.name} beacon reached. You have control.` };
    // Solid planet: hover 12 su above the landing beacon, then the pilot lands.
    const n = this.apUp.copy(beacon!).sub(this.bodyPos.get(id)!).normalize();
    return { t: t.copy(beacon!).addScaledVector(n, 12), arrive: 5, body: id, floor: 7, done: `Autopilot: over the ${def.name} landing site. Ease down to land.` };
  }

  /** One frame of autopilot: turns the nose, returns throttle and brake. Null when it switched itself off. */
  private autopilotStep(rig: ShipRig, dt: number): { throttle: number; brake: number } | null {
    if (!this.ap) return null;
    if (this.outOfRange()) {
      this.stopAutopilot("Autopilot off: beyond certified range.");
      return null;
    }
    if (this.fuel <= 0) {
      this.stopAutopilot("Autopilot off: tanks empty.");
      return null;
    }
    const tg = this.apTarget();
    const p = this.flightPos;
    const v = this.flightV;
    const out = apPlan({
      pos: [p.x, p.y, p.z],
      vel: [v.x, v.y, v.z],
      target: [tg.t.x, tg.t.y, tg.t.z],
      arrive: tg.arrive,
      cap: this.speedCap(),
      bodies: this.apBodies,
      targetBody: tg.body,
      floor: tg.floor,
    });
    if (out.phase === "arrived") {
      haptic.success();
      this.stopAutopilot(tg.done);
      return { throttle: 0, brake: 1 };
    }
    if (out.phase !== this.ap.phase) {
      this.ap.phase = out.phase;
      this.notifyNow = true;
    }
    // Nose towards out.dir, wings level with the local horizon (same basis as orientShip, but eased).
    const z = this.apFwd.set(out.dir[0], out.dir[1], out.dir[2]);
    const up = this.referenceUp(this.apUp);
    const x = this.apX.crossVectors(up, z);
    if (x.lengthSq() < 1e-8) x.crossVectors(this.apY.set(1, 0, 0), z);
    x.normalize();
    const y = this.apY.crossVectors(z, x).normalize();
    this.apBasis.makeBasis(x, y, z);
    this.apQ.setFromRotationMatrix(this.apBasis);
    const k = 1 - Math.exp(-AP_TURN * dt);
    rig.group.quaternion.slerp(this.apQ, k);
    this.bank *= 1 - k;
    return { throttle: out.throttle, brake: out.brake };
  }

  setDest(id: DestId): void {
    this.audio.ui();
    this.chartSun = false;
    const route = DESTS[id].route;
    const range = this.stats().range;
    if (range + 0.01 < route) {
      const gate = gateShip(route);
      this.toast(`${SHIPS[this.save.selected].name} range ${Math.round(range)} can't cover route ${route}. You need ${gate.name} or better.`);
      this.chartFocus = id;
      this.notifyNow = true;
      return;
    }
    this.save.destination = id;
    this.chartFocus = id;
    this.toast(`Nav target: ${DESTS[id].name}.`);
    this.persist(true);
    this.notifyNow = true;
  }

  focusChart(id: DestId): void {
    this.chartFocus = id;
    this.chartSun = false;
    this.notifyNow = true;
  }

  /** solar-sun-v1: Sun ka info card kholo (Sun destination nahi hai, nav target nahi badalta). */
  focusSun(): void {
    this.chartSun = true;
    this.audio.ui();
    this.notifyNow = true;
  }

  /** side-panel-v2: landscape mein details panel screen ka 38% (max 30rem), CSS .sb-pane / .sb-garage-side jaisa formula. */
  private sidePanelFrac(): number {
    const w = this.renderer.domElement.clientWidth || 1;
    return Math.min(0.38, (30 * 16) / w);
  }

  markHint(id: string): void {
    if (this.save.hints.includes(id)) return;
    this.save.hints = [...this.save.hints, id];
    this.persist(true);
    this.notifyNow = true;
  }

  replayHints(): void {
    this.save.hints = [];
    this.persist(true);
    this.toast("Tips will show again.");
    this.notifyNow = true;
  }

  setSettings(partial: Partial<Settings>): void {
    this.save.settings = { ...this.save.settings, ...partial };
    this.audio.setVolume(this.save.settings.volume);
    this.audio.setMuted(this.save.settings.muted);
    this.audio.setAmbient(this.save.settings.ambient);
    setHapticsEnabled(this.save.settings.haptics);
    if (partial.quality) this.applyQuality();
    this.persist(true);
    this.notifyNow = true;
  }

  confirmCheck(part: "fuel" | "eng" | "nav"): void {
    this.audio.ui();
    if (part === "fuel") {
      if (this.fuel < this.stats().fuel * 0.15) {
        this.toast("Tanks are below the launch minimum. Refuel.");
        return;
      }
      this.checks.fuel = true;
    } else if (part === "eng") this.checks.eng = true;
    else if (this.stats().range + 0.01 < DESTS[this.save.destination].route) {
      this.toast("Nav target is outside this ship's certified range.");
      return;
    } else this.checks.nav = true;
    this.notifyNow = true;
  }

  requestLaunch(): void {
    this.audio.unlock();
    if (this.phase !== "cockpit" && this.phase !== "surfaceCockpit") {
      this.toast("Board the ship first.");
      return;
    }
    if (!this.checks.fuel || !this.checks.eng || !this.checks.nav) {
      this.toast("Finish the three preflight checks.");
      return;
    }
    this.phase = this.phase === "surfaceCockpit" ? "surfaceCountdown" : "countdown";
    this.count = 10;
    this.lastBeep = 10;
    this.throttle = 0.45;
    this.camMode = "cockpit";
    this.applyHull();
    this.notifyNow = true;
  }

  refuel(): void {
    this.audio.ui();
    const max = this.stats().fuel;
    const missing = max - this.fuel;
    if (missing < 1) {
      this.toast("Tanks are already full.");
      return;
    }
    if (this.phase === "flight" || this.phase === "liftoff") {
      this.toast("Refuel on the ground.");
      return;
    }
    const remote = this.phase.startsWith("surface");
    const price = refuelCost(missing, remote);
    if (this.save.credits < price) {
      // bugfix-v1: Northline par khali tank + paise nahi = game phans jati thi (Store ships bik bhi nahi sakte).
      // Launch minimum (15%) ke liye paise na hon to 20% tak muft. Doosre planet par "Abort to Earth orbit" pehle se muft hai.
      const min = Math.ceil(max * 0.2);
      if (!remote && this.fuel < min && this.save.credits < refuelCost(max * 0.15 - this.fuel, false)) {
        this.fuel = min;
        this.toast("Emergency fuel: tanks filled to 20% free of charge.");
        this.persist(true);
        this.notifyNow = true;
        return;
      }
      this.toast(`Refuel costs ${price} credits.`);
      return;
    }
    this.save.credits -= price;
    this.fuel = max;
    this.toast("Tanks topped off.");
    this.persist(true);
    this.notifyNow = true;
  }

  abortToOrbit(): void {
    if (this.phase !== "flight" && !this.phase.startsWith("surface")) {
      this.toast("Abort is for when you're off the pad.");
      return;
    }
    this.audio.alarm();
    const earth = BODIES.earth;
    this.ensureFlightRig();
    this.pos().copy(PAD).multiplyScalar(earth.radius + 8);
    const tangent = this.v1.crossVectors(PAD, new THREE.Vector3(0, 1, 0)).normalize();
    this.flightVel().copy(tangent).multiplyScalar(3.4);
    this.orientShip(tangent, PAD);
    this.resetFlightControls();
    this.fuel = Math.max(this.fuel, this.stats().fuel * 0.3);
    this.life = Math.max(this.life, 180);
    this.phase = "flight";
    this.screen = "play";
    this.useScene(this.flightScene, "flight");
    this.attachPuffs(this.flightScene);
    this.toast("Abort burn. You're back in Earth orbit.");
    this.notifyNow = true;
  }

  private installProbe(): void {
    if (!import.meta.env.DEV) return;
    const self = this;
    window.__controlsTest = {
      getYaw: () => self.yaw,
      getSpeed: () => self.speedAbs,
      setKeys: (codes) => self.input.setOverride(codes),
      setSteer: (v) => {
        self.input.steerOverride = v;
      },
    };
    if (new URLSearchParams(location.search).get("qa") === "1") {
      window.__controlsTest.debugBoard = () => self.debugBoard();
      window.__controlsTest.debugLaunch = () => self.debugLaunch();
      window.__controlsTest.debugNear = (id) => self.debugNear(id);
      window.__controlsTest.debugState = () => ({
        phase: self.phase,
        screen: self.screen,
        view: self.view,
        ap: self.ap ? self.ap.phase : null,
        outOfRange: self.outOfRange(),
        fuel: self.fuel,
        range: self.stats().range,
        selected: self.save.selected,
        dest: self.save.destination,
        cinema: self.cinema,
        live: self.cinLive,
        targetDist: self.flightPos.distanceTo(self.apTarget().t),
      });
    }
  }

  private debugBoard(): void {
    if (!this.save.started) this.newGame();
    this.enterPad();
    this.screen = "play";
    const h = this.hatchWorld(this.padRig!, this.v1);
    this.walker.x = h.x + 0.4;
    this.walker.z = h.z + 0.2;
    this.walker.y = 0;
    this.interact();
  }

  private debugLaunch(): void {
    this.debugBoard();
    this.checks = { fuel: true, eng: true, nav: true };
    this.requestLaunch();
    this.count = 0.08;
  }

  private debugNear(id: string): void {
    if (!this.save.started) this.newGame();
    const body = (BODY_IDS.includes(id as BodyId) ? id : "moon") as BodyId;
    this.ensureFlightRig();
    const p = this.bodyPos.get(body)!;
    const n = this.zoneNormal(body, this.v2);
    this.pos().copy(p).addScaledVector(n, BODIES[body].radius + (BODIES[body].gas ? 16 : 14));
    this.flightVel().set(0, 0, 0);
    this.orientShip(n, new THREE.Vector3(0, 1, 0));
    this.fuel = this.stats().fuel;
    this.phase = "flight";
    this.screen = "play";
    this.useScene(this.flightScene, "flight");
    this.attachPuffs(this.flightScene);
    this.notifyNow = true;
  }

  private loop = (t: number): void => {
    if (this.dead) return;
    this.raf = requestAnimationFrame(this.loop);
    this.timer.update(t);
    const dt = Math.min(this.timer.getDelta(), 0.05);
    if (!document.hidden && dt > 0 && !this.fault) {
      try {
        this.update(dt);
      } catch (err) {
        console.error(err);
        this.fault = err instanceof Error ? err.message : "Simulation error";
        this.notifyNow = true;
      }
    }
    if (!this.fault) this.renderer.render(this.activeScene, this.camera);
    this.hudAcc += dt;
    if (this.notifyNow || this.hudAcc > 0.12) {
      this.notifyNow = false;
      this.hudAcc = 0;
      if (!this.dead) this.onChange();
    }
  };

  private update(dt: number): void {
    // cinema-v1: photo mode freezes the simulation and only drives the camera.
    // Travel mode keeps the sim running and overrides the camera at the end of the frame.
    if (this.cinema && !this.cinLive) {
      this.updateCinema(dt);
      return;
    }
    this.frameDt = dt;
    this.menuT += dt;
    if (this.toastT > 0) {
      this.toastT -= dt;
      if (this.toastT <= 0) {
        this.toastText = null;
        this.notifyNow = true;
      }
    }
    this.flash = Math.max(0, this.flash - dt * 1.6);
    const mouse = this.input.consumeMouse();
    this.clockMouse.x = mouse.x;
    this.clockMouse.y = mouse.y;
    const pulses = this.input.consumePulses();
    const click = this.input.consumeClick();
    const drag = this.input.consumeDrag();
    const wheel = this.input.consumeWheel();
    this.handleEdges(pulses);
    // cinema-v1: C / G opened photo mode this frame; skip the sim so the camera doesn't pop back.
    if (this.cinema && !this.cinLive) return;
    this.look = this.input.consumeLook(); // free-cam-v1: consumed every frame so nothing piles up
    this.frameWheel = wheel;
    if (this.phase !== "flight" && this.atmoBody) {
      this.atmoBody = null;
      this.atmoDepth = 0;
      this.atmoAud = 0;
      this.audio.setAtmo(0);
    }

    if (this.view === "solar" && click) this.pickSolar(click);
    else if (click && this.screen === "play" && this.modalQ.length === 0) this.input.requestLock();

    const simulate = this.screen === "play" && this.modalQ.length === 0 && !this.contracts.result;
    if (this.view === "menu") this.animMenu(dt);
    else if (this.view === "garage") this.animGarage(dt, drag, wheel);
    else if (this.view === "solar") this.animSolar(dt, drag, wheel);
    else if (simulate) {
      this.animPlay(dt);
      this.tickContracts(dt);
      if (this.landing) {
        this.landingT -= dt;
        if (this.landingT <= 0) this.dismissLanding();
      }
    }
    // cinema-v1: live travel camera runs after the sim so it follows the moving ship.
    if (this.cinema && this.cinLive) this.updateCinema(dt);
    this.syncContractMarkers(dt);
    this.tickSpin(dt);

    this.saveT += dt;
    if (this.saveT > 2) {
      this.saveT = 0;
      this.captureResume();
      this.persist(false);
    }
  }

  private handleEdges(pulses: { interact: boolean; launch: boolean; cam: boolean }): void {
    const e = this.input.held("KeyE") || this.input.held("KeyF");
    if ((e && !this.prevE) || pulses.interact) this.interact();
    this.prevE = e;
    const c = this.input.held("KeyC");
    const camTap = (c && !this.prevC) || pulses.cam;
    if (camTap) {
      // cinema-v1: flight C = cinematic travel (autopilot + movie camera); EVA = photo mode.
      if (this.phase === "flight") this.cinemaTravel();
      else if (this.phase === "eva") this.cinemaEnter(false);
      else this.cycleCam();
    }
    this.prevC = c;
    const v = this.input.held("KeyV");
    if (v && !this.prevV && this.phase === "flight") this.levelShip(false);
    this.prevV = v;
    const pk = this.input.held("KeyP");
    if (pk && !this.prevP && this.phase === "flight") this.toggleAutopilot();
    this.prevP = pk;
    const rk = this.input.held("KeyR");
    if (rk && !this.prevR) this.scanNow();
    this.prevR = rk;
    // cinema-v1: G opens director mode from play.
    const gk = this.input.held("KeyG");
    if (gk && !this.prevG && this.screen === "play") this.cinemaEnter();
    this.prevG = gk;
    const esc = this.input.held("Escape");
    if (esc && !this.prevEsc) this.onEsc();
    this.prevEsc = esc;
    if (pulses.launch) this.requestLaunch();
  }

  // phone-fix-escape-v1
  escape(): void {
    this.onEsc();
  }

  // cinema-v1: director / photo mode -------------------------------------------------
  /** Freeze the sim and orbit the camera around the current subject (photo mode). */
  cinemaEnter(live = false): void {
    if (this.cinema || this.screen !== "play" || this.fault) return;
    if (this.modalQ.length || this.contracts.result) return;
    this.cinema = true;
    this.cinLive = live;
    this.cinAuto = true;
    this.cinDolly = 0;
    this.input.exitLock();
    const t = this.cinemaTarget(this.cinSubject);
    const off = this.v1.copy(this.camera.position).sub(t);
    const flightRig = this.phase === "flight" ? this.flightRig : null;
    if (flightRig) {
      // Frame the hull: the ship is scaled by FLIGHT_SCALE, so a fixed distance is too far for small ships.
      this.cinDist = THREE.MathUtils.clamp(flightRig.half.z * flightRig.group.scale.x * 6.2, 2.4, 6.5);
    } else if (this.phase === "eva") {
      this.cinDist = 1.6; // the astronaut is tiny next to the shuttle
    } else {
      this.cinDist = 9;
    }
    this.cinYaw = Math.atan2(off.x, off.z);
    this.cinPitch = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(off.y / Math.max(1, off.length()), -1, 1)), 0.12, 1.1);
    if (this.phase === "flight") {
      // 3/4 view with the planet behind the ship: camera sits outward from the body, swung to one side.
      const c = this.bodyPos.get(this.dominant());
      if (c) {
        const out = this.v2.copy(t).sub(c).normalize();
        const lat = this.v3.crossVectors(out, this.v4.set(0, 1, 0));
        if (lat.lengthSq() < 1e-4) lat.set(1, 0, 0);
        lat.normalize();
        const dir = this.v5
          .copy(out)
          .multiplyScalar(0.8)
          .addScaledVector(lat, 0.6)
          .addScaledVector(this.v4.set(0, 1, 0), 0.05)
          .normalize();
        this.cinYaw = Math.atan2(dir.x, dir.z);
        this.cinPitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
      }
    }
    this.cinFov = this.camera.fov;
    this.audio.setAtmo(0);
    this.cinemaClean(true);
    this.notifyNow = true;
  }

  /**
   * cinema-v1: C in flight = cinematic travel. The ship keeps flying (autopilot to the
   * current destination when a route exists) while the camera does the movie shots.
   */
  cinemaTravel(): void {
    if (this.cinema) {
      this.cinemaExit();
      return;
    }
    if (this.screen !== "play" || this.fault || this.modalQ.length || this.contracts.result) return;
    if (this.phase !== "flight") {
      this.cinemaEnter(false);
      return;
    }
    // Range/fuel checks live inside toggleAutopilot; without a route the camera still flies along.
    this.cinApWasOn = !!this.ap;
    if (!this.ap && !this.outOfRange() && this.fuel > 0) this.toggleAutopilot();
    this.cinemaEnter(true);
  }

  cinemaExit(): void {
    if (!this.cinema) return;
    const wasLive = this.cinLive;
    this.cinema = false;
    this.cinLive = false;
    if (wasLive && !this.cinApWasOn) this.stopAutopilot(null); // exiting hands the controls back
    this.cinDolly = 0;
    this.cinemaClean(false);
    this.camera.fov = this.cinFov;
    this.camera.updateProjectionMatrix();
    this.notifyNow = true;
  }

  /** Hide 3D gameplay UI (contract markers, destination beacons + beams) so the shot is clean. */
  private cinemaClean(on: boolean): void {
    if (this.markerGroup) this.markerGroup.visible = !on;
    if (this.view !== "flight") return;
    this.flightScene.traverse((o) => {
      if (o.userData.beacon || o.userData.beaconBeam) o.visible = !on;
    });
  }

  cinemaOrbit(dx: number, dy: number): void {
    if (!this.cinema) return;
    this.cinAuto = false;
    this.cinYaw -= dx * 0.007;
    this.cinPitch = THREE.MathUtils.clamp(this.cinPitch + dy * 0.006, -0.85, 1.25);
  }

  cinemaZoom(delta: number): void {
    if (!this.cinema) return;
    this.cinAuto = false;
    this.cinDist = THREE.MathUtils.clamp(this.cinDist * (1 + delta * 0.0013), 2.2, 600);
  }

  cinemaAuto(on: boolean): void {
    this.cinAuto = on;
  }

  /** Vertigo / dolly zoom: FOV and distance move together so the subject keeps its size. */
  cinemaDolly(): void {
    if (!this.cinema) return;
    this.cinDolly = CIN_DOLLY_TIME;
    this.cinAuto = false;
  }

  /** Render one clean frame and return it as a PNG data URL. */
  cinemaShot(): string | null {
    if (!this.cinema) return null;
    try {
      this.renderer.render(this.activeScene, this.camera);
      return this.canvas.toDataURL("image/png");
    } catch {
      return null;
    }
  }

  private cinemaTarget(out: THREE.Vector3): THREE.Vector3 {
    if (this.phase === "flight") return out.copy(this.flightPos);
    if (this.phase === "eva") return out.copy(this.evaPos);
    if (this.phase === "surface") return out.set(this.walker.x, this.walker.y + 1.25, this.walker.z);
    const rig = this.phase.startsWith("surface") ? this.surfaceRig : this.padRig;
    if (rig) return out.copy(rig.group.position).setY(rig.group.position.y + 1.5);
    return out.copy(this.camera.position);
  }

  private updateCinema(dt: number): void {
    this.frameDt = dt;
    // Drain the input queues: nothing should replay when the sim resumes.
    this.input.consumeMouse();
    this.input.consumePulses();
    this.input.consumeClick();
    this.input.consumeDrag();
    this.input.consumeWheel();
    this.input.consumeLook();

    const g = this.input.held("KeyG");
    if (g && !this.prevG) this.cinemaExit();
    this.prevG = g;
    const esc = this.input.held("Escape");
    if (esc && !this.prevEsc) this.cinemaExit();
    this.prevEsc = esc;
    const ck = this.input.held("KeyC");
    if (ck && !this.prevC) this.cinemaExit();
    this.prevC = ck;

    // Landing-zone rings are drawn by updateFlight; keep them off for the shot (they come back on exit).
    for (const r of this.zoneRings) r.mesh.visible = false;

    const t = this.cinemaTarget(this.cinSubject);
    if (this.cinAuto && this.cinDolly <= 0) {
      // cinema-v1: while travelling, keep the destination planet behind the ship instead of
      // free-spinning away from it (photo mode keeps the slow orbit).
      const body = this.cinLive ? DESTS[this.save.destination].body : null;
      const c = body ? this.bodyPos.get(body) : null;
      if (c) {
        const out = this.v2.copy(t).sub(c);
        if (out.lengthSq() > 1e-6) {
          out.normalize();
          const lat = this.v3.crossVectors(out, this.v4.set(0, 1, 0));
          if (lat.lengthSq() < 1e-4) lat.set(1, 0, 0);
          else lat.normalize();
          const dir = this.v5
            .copy(out)
            .multiplyScalar(0.78)
            .addScaledVector(lat, 0.5)
            .addScaledVector(this.v4.set(0, 1, 0), 0.08)
            .normalize();
          const yawD = Math.atan2(dir.x, dir.z);
          const pitchD = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
          const k = Math.min(1, dt * 0.55);
          const dy = THREE.MathUtils.euclideanModulo(yawD - this.cinYaw + Math.PI, Math.PI * 2) - Math.PI;
          this.cinYaw += dy * k;
          this.cinPitch += (pitchD - this.cinPitch) * k;
        }
      } else {
        this.cinYaw += dt * 0.09;
      }
    }

    let dist = this.cinDist;
    let fov = this.cinFov;

    if (this.cinDolly > 0) {
      this.cinDolly = Math.max(0, this.cinDolly - dt);
      const k = 1 - this.cinDolly / CIN_DOLLY_TIME;
      const e = k * k * (3 - 2 * k);
      fov = THREE.MathUtils.lerp(34, 88, e);
      // Keep the subject the same size on screen: distance * tan(fov/2) stays constant.
      dist = (this.cinDist * Math.tan(THREE.MathUtils.degToRad(17))) / Math.tan(THREE.MathUtils.degToRad(fov / 2));
    }

    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    const cp = Math.cos(this.cinPitch);
    this.v1.set(
      t.x + Math.sin(this.cinYaw) * cp * dist,
      t.y + Math.sin(this.cinPitch) * dist,
      t.z + Math.cos(this.cinYaw) * cp * dist,
    );

    if (this.phase === "flight") {
      const b = this.dominant();
      const c = this.bodyPos.get(b);
      if (c) {
        const minR = BODIES[b].radius + 0.6;
        this.v2.copy(this.v1).sub(c);
        const l = this.v2.length();
        if (l < minR) this.v1.copy(c).addScaledVector(this.v2, minR / Math.max(l, 1e-4));
      }
      // cinema-v1: near Vesper Station the orbit camera can end up inside the hull; stop it
      // at the first surface between the ship and the camera so the shot stays clean.
      if (this.stationGroup && this.stationGroup.position.distanceToSquared(t) < 3600) {
        this.v2.copy(this.v1).sub(t);
        const want = this.v2.length();
        if (want > 1e-3) {
          this.v2.divideScalar(want);
          this.cinRay.set(t, this.v2);
          const hit = this.cinRay.intersectObject(this.stationGroup, true)[0];
          if (hit && hit.distance < want - 0.1) {
            this.v1.copy(t).addScaledVector(this.v2, Math.max(1.2, hit.distance - 0.35));
          }
        }
      }
    }

    this.camera.position.copy(this.v1);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(t);
  }

  private onEsc(): void {
    if (this.cinema) {
      this.cinemaExit();
      return;
    }
    if (this.modalQ.length) {
      this.ackModal();
      return;
    }
    if (this.confirmNew || this.confirmReset) {
      this.confirmNew = false;
      this.confirmReset = false;
      this.notifyNow = true;
      return;
    }
    if (this.screen === "pause") this.resumePlay();
    else if (this.screen === "play") this.pause();
    else if (this.screen !== "menu") this.back();
  }

  /** Pause menu: chase <-> cockpit (C in flight now opens Cinema instead). */
  toggleCam(): void {
    if (this.phase !== "flight" && this.phase !== "countdown" && this.phase !== "liftoff") return;
    this.cycleCam();
  }

  private cycleCam(): void {
    if (this.phase === "pad" || this.phase === "surface") {
      this.camDist = this.camDist > 6 ? 4.2 : 6.6;
      return;
    }
    this.camMode = this.camMode === "chase" ? "cockpit" : "chase";
    this.applyHull();
    this.notifyNow = true;
  }

  private interact(): void {
    if (this.screen !== "play" || this.modalQ.length) return;
    if (this.phase === "countdown" || this.phase === "surfaceCountdown") {
      this.phase = this.phase === "countdown" ? "cockpit" : "surfaceCockpit";
      this.throttle = 0;
      this.audio.setThrottle(0);
      this.toast("Countdown aborted.");
      this.notifyNow = true;
      return;
    }
    if (this.phase === "cockpit" || this.phase === "surfaceCockpit") {
      this.exitHatch();
      return;
    }
    if (this.phase === "flight") {
      if (this.canStartEva()) this.startEva();
      return;
    }
    if (this.phase === "eva") {
      if (this.evaLock <= 0 && this.evaPos.distanceTo(this.flightPos) < EVA_AIRLOCK) this.endEva();
      return;
    }
    const spot = this.contractSpotNear();
    if (spot) {
      if (this.contracts.interact(spot.key)) {
        this.audio.beep(660, 0.1, "triangle", 0.06);
        haptic.tap();
        this.persist(true);
      }
      return;
    }
    if (this.phase === "pad") {
      const h = this.hatchWorld(this.padRig!, this.v1);
      if (this.walkerDist(h) < 2.6) {
        this.board("cockpit");
        return;
      }
      if (this.walkerDistXYZ(7.5, -5) < 2.8) {
        this.refuel();
        return;
      }
    }
    if (this.phase === "surface" && this.surfaceRig && this.terrain) {
      for (const s of this.terrain.samples) {
        if (!s.visible) continue;
        if (this.walkerDist(s.position) < 2.1) {
          this.collectSample(s);
          return;
        }
      }
      const h = this.hatchWorld(this.surfaceRig, this.v1);
      if (this.walkerDist(h) < 2.6) this.board("surfaceCockpit");
    }
  }

  private board(next: "cockpit" | "surfaceCockpit"): void {
    this.phase = next;
    this.camMode = "cockpit";
    this.checks = { fuel: false, eng: false, nav: false };
    this.lookX = 0;
    this.lookY = 0;
    this.astro.group.visible = false;
    this.applyHull();
    this.input.exitLock();
    this.toast(next === "cockpit" ? "Preflight the three checks, then ignite." : "Ascent checklist. Confirm tanks, engines, and the route home.");
    this.notifyNow = true;
  }

  private exitHatch(): void {
    const rig = this.phase.startsWith("surface") ? this.surfaceRig : this.padRig;
    this.phase = this.phase.startsWith("surface") ? "surface" : "pad";
    this.camMode = "chase";
    this.throttle = 0;
    this.audio.setThrottle(0);
    if (rig) {
      const h = this.hatchWorld(rig, this.v1);
      this.walker.x = h.x + 1.1;
      this.walker.z = h.z;
      this.walker.vy = 0;
    }
    this.astro.group.visible = true;
    this.applyHull();
    this.notifyNow = true;
  }

  private collectSample(mesh: THREE.Object3D): void {
    mesh.visible = false;
    const body = this.surfaceBody;
    const prev = this.save.samples[body] ?? 0;
    const next = prev + 1;
    this.save.samples[body] = next;
    this.audio.ui();
    if (prev < 3 && next >= 3) {
      if (body === "moon") this.tryEvent("moon-samples");
      if (body === "mars") this.tryEvent("mars-samples");
    } else if (next > 3) {
      this.save.credits += 100;
      this.toast("Extra sample stowed. +100 cr");
    } else this.toast(`Sample ${Math.min(next, 3)} of 3.`);
    this.persist(true);
    this.notifyNow = true;
  }

  private animPlay(dt: number): void {
    if (this.phase === "pad" || this.phase === "surface") this.updateWalker(dt);
    else if (this.phase === "cockpit" || this.phase === "surfaceCockpit") this.updateCockpitCam(dt);
    else if (this.phase === "countdown" || this.phase === "surfaceCountdown") this.updateCountdown(dt);
    else if (this.phase === "liftoff" || this.phase === "surfaceLiftoff") this.updateLiftoff(dt);
    else if (this.phase === "flight") this.updateFlight(dt);
    else if (this.phase === "eva") this.updateEva(dt);
    if (this.phase === "flight" || this.phase === "eva") this.updateStationAlarm(dt);
    this.screenT += dt;
    if (this.screenT > 0.25 && this.camMode === "cockpit") {
      this.screenT = 0;
      this.paintInstruments();
    }
  }

  private updateWalker(dt: number): void {
    const moon = this.phase === "surface" && this.surfaceBody === "moon";
    const mars = this.phase === "surface" && this.surfaceBody === "mars";
    const g = this.phase === "pad" ? 14 : moon ? 1.62 : mars ? 3.71 : 9;
    let steer = 0;
    let throttle = 0;
    if (this.input.steerOverride !== null) steer = this.input.steerOverride;
    else {
      if (this.input.held("KeyA") || this.input.held("ArrowLeft")) steer += 1;
      if (this.input.held("KeyD") || this.input.held("ArrowRight")) steer -= 1;
    }
    if (this.input.held("KeyW") || this.input.held("ArrowUp")) throttle += 1;
    if (this.input.held("KeyS") || this.input.held("ArrowDown")) throttle -= 1;
    const touch = this.input.touch;
    if (!this.input.hasOverride) {
      steer += -touch.x;
      throttle += touch.y;
    }
    steer = THREE.MathUtils.clamp(steer, -1, 1);
    throttle = THREE.MathUtils.clamp(throttle, -1, 1);
    if (this.input.pointerLocked) {
      this.walker.yaw -= this.clockMouse.x * this.save.settings.sens;
      this.walker.pitch = THREE.MathUtils.clamp(
        this.walker.pitch + this.clockMouse.y * this.save.settings.sens,
        -0.2,
        1.05,
      );
    }
    // A → +yaw. forward = (-sin yaw, -cos yaw) so +yaw noses left on the chase cam.
    this.walker.yaw += steer * 2.6 * dt;
    const yaw = this.walker.yaw;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const run = this.input.held("ShiftLeft") || this.input.held("ShiftRight") || touch.run;
    const max = (run ? 6.5 : 3.55) * (throttle < 0 ? 0.65 : 1);
    const target = throttle * max;
    if (this.walker.speed < target) this.walker.speed = Math.min(target, this.walker.speed + 14 * dt);
    else this.walker.speed = Math.max(target, this.walker.speed - 18 * dt);
    this.walker.x += fx * this.walker.speed * dt;
    this.walker.z += fz * this.walker.speed * dt;
    const lim = this.phase === "pad" ? 30 : 52;
    const radial = Math.hypot(this.walker.x, this.walker.z);
    if (radial > lim) {
      this.walker.x *= lim / radial;
      this.walker.z *= lim / radial;
    }
    const rig = this.phase === "pad" ? this.padRig : this.surfaceRig;
    if (rig) this.pushShip(rig);
    if (this.terrain && this.phase === "surface") {
      for (const rock of this.terrain.rocks) {
        const dx = this.walker.x - rock.x;
        const dz = this.walker.z - rock.z;
        const d = Math.hypot(dx, dz);
        if (d < rock.r && d > 0.001) {
          this.walker.x = rock.x + (dx / d) * rock.r;
          this.walker.z = rock.z + (dz / d) * rock.r;
        }
      }
    }
    const ground =
      this.phase === "surface" && this.terrain ? this.terrain.heightAt(this.walker.x, this.walker.z) : 0;
    const jump = this.input.held("Space") || touch.jump;
    if (jump && !this.jumpHeld && this.walker.grounded) {
      const hop = this.phase === "pad" ? 1.15 : moon ? 2.4 : 1.4;
      this.walker.vy = Math.sqrt(2 * g * hop);
      this.walker.grounded = false;
    }
    this.jumpHeld = jump;
    this.walker.vy -= g * dt;
    this.walker.y += this.walker.vy * dt;
    if (this.walker.y <= ground) {
      this.walker.y = ground;
      this.walker.vy = 0;
      this.walker.grounded = true;
    } else this.walker.grounded = false;

    const moving = Math.abs(this.walker.speed) > 0.35 && this.walker.grounded;
    const amp = moving ? 0.75 : 0;
    if (moving) this.walker.phase += dt * (run ? 11 : 8) * (Math.abs(this.walker.speed) / 3.5);
    this.astro.legL.rotation.x = Math.sin(this.walker.phase) * amp;
    this.astro.legR.rotation.x = Math.sin(this.walker.phase + Math.PI) * amp;
    this.astro.armL.rotation.x = Math.sin(this.walker.phase + Math.PI) * amp * 0.65;
    this.astro.armR.rotation.x = Math.sin(this.walker.phase) * amp * 0.65;
    const bob = moving ? Math.abs(Math.sin(this.walker.phase)) * 0.05 : 0;
    this.astro.group.position.set(this.walker.x, this.walker.y + bob, this.walker.z);
    this.orientFlat(this.astro.group, fx, fz);
    this.yaw = this.walker.yaw;
    this.speedAbs = Math.abs(this.walker.speed);

    if (moving) {
      this.footT -= dt;
      const step = run ? 0.28 : 0.42;
      if (this.footT <= 0) {
        this.footT = step;
        this.audio.foot();
      }
    }
    if (this.phase === "surface") {
      this.ox -= (mars ? 1.55 : 1.2) * dt;
      if (this.ox <= 0) {
        this.ox = 40;
        if (rig) {
          const h = this.hatchWorld(rig, this.v1);
          this.walker.x = h.x + 1.2;
          this.walker.z = h.z;
        }
        this.audio.alarm();
        this.toast("Suit pressure critical. Back to the hatch.");
      }
      this.lamp.intensity = moon ? 6 : 1.2;
    } else this.lamp.intensity = 0;

    const cp = this.walker.pitch;
    const dist = this.camDist;
    const back = dist * Math.cos(cp);
    const up = 1.35 + dist * Math.sin(cp);
    this.v4.set(this.walker.x - fx * back, this.walker.y + up, this.walker.z - fz * back);
    const k = 1 - Math.exp(-8 * dt);
    this.camera.position.lerp(this.v4, k);
    this.camera.lookAt(this.walker.x, this.walker.y + 1.45, this.walker.z);
    this.applyShake();
  }

  // ---- eva-v1: spacewalk at Vesper Station ----------------------------------------------------------
  // The shuttle is frozen while you are outside (updateFlight does not run), and the spacewalk has its own controls,
  // so nothing you press out here can move the ship. Movement is velocity + damping (jetpack), not real physics.

  private canStartEva(): boolean {
    return this.phase === "flight" && this.flightPos.distanceTo(this.station) < EVA_START_RANGE && this.velLen() < EVA_START_SPEED;
  }

  private startEva(): void {
    const rig = this.ensureFlightRig();
    this.throttle = 0;
    this.audio.setThrottle(0);
    this.glow(rig, 0);
    this.flightV.set(0, 0, 0);
    this.phase = "eva";
    this.camMode = "chase";
    this.resetFlightControls();
    const up = this.v2.set(0, 1, 0).applyQuaternion(rig.group.quaternion);
    this.evaPos.copy(this.flightPos).addScaledVector(up, 1.6);
    this.evaVel.set(0, 0, 0);
    this.v1.copy(this.station).sub(this.evaPos);
    this.evaYaw = Math.atan2(-this.v1.x, -this.v1.z);
    this.evaLock = 0.8;
    this.evaHitCd = 0;
    this.evaDrain = 1;
    if (!this.contractOxygen()) this.ox = 100; // free-roam: fresh suit
    this.astro.group.scale.setScalar(EVA_SCALE);
    this.astro.group.visible = true;
    this.lamp.intensity = 0;
    this.flightScene.add(this.astro.group);
    this.spawnDebris(this.contracts.hazards().debris);
    this.toast("EVA: stay near the shuttle. Hold E on a glowing marker to repair.");
    this.notifyNow = true;
  }

  private endEva(): void {
    this.cleanupEva();
    this.phase = "flight";
    this.camMode = "chase";
    this.resetFlightControls();
    this.throttle = 0;
    this.audio.setThrottle(0);
    this.contracts.handle({ type: "evaEnded" });
    this.toast("Airlock sealed. Back in the shuttle.");
    this.persist(true);
    this.notifyNow = true;
  }

  /** Put the astronaut back where the walker scenes expect it and drop the debris. Safe to call at any time. */
  private cleanupEva(): void {
    this.clearDebris();
    this.evaVel.set(0, 0, 0);
    this.evaHolding = false;
    this.evaDrain = 1;
    if (this.astro.group.parent === this.flightScene) {
      this.flightScene.remove(this.astro.group);
      this.padScene.add(this.astro.group);
    }
    this.astro.group.scale.setScalar(1);
    this.astro.group.visible = false;
    if (this.phase === "eva") this.phase = "flight";
  }

  private clearDebris(): void {
    if (this.debrisGroup) {
      this.debrisGroup.parent?.remove(this.debrisGroup);
      this.disposeObject(this.debrisGroup);
    }
    this.debrisGroup = null;
    this.debris = [];
  }

  private spawnDebris(n: number): void {
    this.clearDebris();
    if (n <= 0) return;
    const g = new THREE.Group();
    g.name = "evaDebris";
    const mat = new THREE.MeshStandardMaterial({ color: 0x6b6f78, roughness: 0.9, flatShading: true });
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2 + i * 0.03, 0), mat);
      const a = (i / n) * Math.PI * 2 + 0.6;
      mesh.position.set(this.station.x + Math.cos(a) * 4.5, this.station.y + (i - 1) * 1.6, this.station.z + Math.sin(a) * 4.5);
      const vel = new THREE.Vector3(-Math.sin(a), (i % 2 ? 0.1 : -0.1), Math.cos(a)).multiplyScalar(0.55 + i * 0.12);
      g.add(mesh);
      this.debris.push({ mesh, vel, spin: new THREE.Vector3(0.6 + i * 0.3, 0.9, 0.4) });
    }
    this.debrisGroup = g;
    this.flightScene.add(g);
  }

  /** The repair marker the astronaut is hovering at, if any. */
  /** True when the active contract carries its own EVA oxygen tank (otherwise the free-roam suit oxygen `ox` is used). */
  private contractOxygen(): boolean {
    const a = this.contracts.data.active;
    return !!a && a.oxygenLeft !== null && a.oxygenLeft !== undefined;
  }

  private evaSpotNear(): SpotView | null {
    if (this.phase !== "eva" || !this.contracts.activeId) return null;
    for (const sp of this.contracts.spots("eva", null)) {
      this.v3.set(this.station.x + sp.x, this.station.y + (sp.y ?? 0), this.station.z + sp.z);
      if (this.evaPos.distanceTo(this.v3) < EVA_REACH) return sp;
    }
    return null;
  }

  private updateEva(dt: number): void {
    const inp = this.input;
    const t = inp.touch;
    this.evaLock = Math.max(0, this.evaLock - dt);
    this.evaHitCd = Math.max(0, this.evaHitCd - dt);
    let turn = 0;
    let fwd = 0;
    let vert = 0;
    if (inp.steerOverride !== null) turn = inp.steerOverride;
    else {
      if (inp.held("KeyA") || inp.held("ArrowLeft")) turn += 1;
      if (inp.held("KeyD") || inp.held("ArrowRight")) turn -= 1;
    }
    if (inp.held("KeyW") || inp.held("ArrowUp")) fwd += 1;
    if (inp.held("KeyS") || inp.held("ArrowDown")) fwd -= 1;
    if (inp.held("Space")) vert += 1;
    if (inp.held("KeyX") || inp.held("ControlLeft")) vert -= 1;
    turn += -t.x;
    fwd += t.y;
    if (t.rcsUp) vert += 1;
    if (t.rcsDown) vert -= 1;
    turn = THREE.MathUtils.clamp(turn, -1, 1);
    fwd = THREE.MathUtils.clamp(fwd, -1, 1);
    vert = THREE.MathUtils.clamp(vert, -1, 1);
    if (inp.pointerLocked) this.evaYaw -= this.clockMouse.x * this.save.settings.sens;
    this.evaYaw += turn * 2.2 * dt;
    const fx = -Math.sin(this.evaYaw);
    const fz = -Math.cos(this.evaYaw);
    const boost = inp.held("ShiftLeft") || inp.held("ShiftRight") ? 1.6 : 1;
    this.evaVel.x += fx * fwd * EVA_ACCEL * boost * dt;
    this.evaVel.z += fz * fwd * EVA_ACCEL * boost * dt;
    this.evaVel.y += vert * EVA_ACCEL * dt;
    this.evaVel.multiplyScalar(Math.exp(-(fwd || vert ? 0.7 : 1.4) * dt));
    const cap = EVA_MAX * boost;
    if (this.evaVel.length() > cap) this.evaVel.setLength(cap);
    this.evaPos.addScaledVector(this.evaVel, dt);

    // solid station module (capsule along x) and shuttle (sphere): push the astronaut out, never through
    const sx = this.evaPos.x - this.station.x;
    const cx = THREE.MathUtils.clamp(sx, -2.5, 2.5);
    this.v3.set(sx - cx, this.evaPos.y - this.station.y, this.evaPos.z - this.station.z);
    const dm = this.v3.length();
    if (dm < 1.05 && dm > 1e-4) {
      this.evaPos.set(this.station.x + cx, this.station.y, this.station.z).addScaledVector(this.v3, 1.05 / dm);
      this.evaVel.addScaledVector(this.v3, -this.evaVel.dot(this.v3) / (dm * dm));
    }
    this.v3.copy(this.evaPos).sub(this.flightPos);
    const ds = this.v3.length();
    if (ds < 0.55 && ds > 1e-4) this.evaPos.copy(this.flightPos).addScaledVector(this.v3, 0.55 / ds);

    // distance from the shuttle: drain 1x -> 3x, soft limit only
    const range = this.evaPos.distanceTo(this.flightPos);
    this.evaDrain = 1 + 2 * THREE.MathUtils.clamp((range - EVA_RANGE_SAFE) / (EVA_RANGE_MAX - EVA_RANGE_SAFE), 0, 1);

    // hold E (keyboard or the phone's E button) on a marker
    const sp = this.evaSpotNear();
    const holdE = inp.held("KeyE") || t.interactHold;
    this.evaHolding = !!sp && holdE;
    if (sp && holdE && this.contracts.hold(sp.key, dt)) {
      this.evaHoldT -= dt;
      if (this.evaHoldT <= 0) {
        this.evaHoldT = 0.32;
        this.audio.beep(520 + Math.random() * 120, 0.05, "triangle", 0.035);
        haptic.tap();
      }
    } else this.evaHoldT = 0;

    // free-roam (no contract oxygen): same suit oxygen as the surface walker, drained faster the further you drift.
    // Empty tank is not a fail: you are pulled back to the airlock, like the hatch reset on a surface walk.
    if (!this.contractOxygen()) {
      this.ox -= 1.2 * this.evaDrain * dt;
      if (this.ox <= 0) {
        this.ox = 40;
        const up = this.v2.set(0, 1, 0).applyQuaternion(this.ensureFlightRig().group.quaternion);
        this.evaPos.copy(this.flightPos).addScaledVector(up, 1.6);
        this.evaVel.set(0, 0, 0);
        this.evaLock = 0.8;
        this.audio.alarm();
        this.toast("Suit oxygen critical. Pulled back to the shuttle.");
      }
    }

    this.updateDebris(dt);

    // astronaut model: upright, facing its heading, arms and legs trail a little when thrusting
    const sway = Math.min(1, this.evaVel.length() / EVA_MAX) * 0.5;
    this.astro.legL.rotation.x = sway;
    this.astro.legR.rotation.x = sway * 0.7;
    this.astro.armL.rotation.x = -sway * 0.4;
    this.astro.armR.rotation.x = -sway * 0.4;
    this.astro.group.position.set(this.evaPos.x, this.evaPos.y - 1.15 * EVA_SCALE, this.evaPos.z);
    this.orientFlat(this.astro.group, fx, fz);
    this.yaw = this.evaYaw;
    this.speedAbs = this.evaVel.length();
    this.updateEvaCam(dt);
  }

  private updateDebris(dt: number): void {
    if (!this.debris.length) return;
    const hit = this.evaHitCd <= 0;
    for (const d of this.debris) {
      d.mesh.position.addScaledVector(d.vel, dt);
      d.mesh.rotation.x += d.spin.x * dt;
      d.mesh.rotation.y += d.spin.y * dt;
      this.v3.copy(d.mesh.position).sub(this.station);
      if (this.v3.length() > 9) d.vel.addScaledVector(this.v3, -0.8 * dt / Math.max(1, this.v3.length()) * 6);
      if (hit && d.mesh.position.distanceTo(this.evaPos) < 0.42) {
        this.evaHitCd = 1.2;
        this.v4.copy(this.evaPos).sub(d.mesh.position).normalize();
        this.evaVel.addScaledVector(this.v4, 2);
        this.contracts.drainOxygen(DEBRIS_PENALTY);
        this.audio.alarm();
        haptic.heavy();
        this.toast(`Debris hit. -${DEBRIS_PENALTY} s of oxygen.`);
        this.notifyNow = true;
      }
    }
  }

  private updateEvaCam(dt: number): void {
    this.stepFreeCam(dt);
    const L = this.look;
    const R0 = Math.hypot(1.7, 0.55) * this.fcZoom;
    const pa = Math.atan2(0.55, 1.7) + this.fcPitch;
    const cp = Math.cos(pa);
    const a = this.evaYaw - this.fcYaw;
    this.v4.set(this.evaPos.x + Math.sin(a) * cp * R0, this.evaPos.y + Math.sin(pa) * R0, this.evaPos.z + Math.cos(a) * cp * R0);
    const off = Math.abs(this.fcYaw) + Math.abs(this.fcPitch) + Math.abs(this.fcZoom - 1) > 0.02;
    const rate = L.active || this.fcHold > 0 || off ? 12 : 6;
    this.camera.position.lerp(this.v4, 1 - Math.exp(-rate * dt));
    this.camera.lookAt(this.evaPos);
  }

  /** Station alarm: red blink while the contract timer or the oxygen is in its last 30 s (the same pulse the HUD uses). */
  private updateStationAlarm(dt: number): void {
    if (!this.stationAlarm || !this.stationAlarmMat) return;
    this.alarmCheck -= dt;
    if (this.alarmCheck <= 0) {
      this.alarmCheck = 0.3;
      const v = this.contracts.activeId ? this.contracts.activeView() : null;
      this.alarmLow = !!v && !!((v.time && v.time.urgency.pulse) || (v.oxygen && v.oxygen.urgency.pulse));
    }
    this.alarmT += dt;
    const on = this.alarmLow && Math.sin(this.alarmT * 9) > 0;
    this.stationAlarm.intensity = on ? 6 : 0;
    this.stationAlarmMat.color.setHex(on ? 0xff3322 : 0x4a0d0d);
  }

  private evaSnap(): Snap["eva"] {
    if (this.phase !== "eva") return null;
    const range = this.evaPos.distanceTo(this.flightPos);
    const c = this.flightPos.clone().applyMatrix4(this.camera.matrixWorldInverse);
    let hold = 0;
    const sp = this.evaSpotNear();
    const act = this.contracts.data.active;
    const st = sp && act ? act.objectives[sp.key] : null;
    if (st) hold = Math.min(1, st.value / Math.max(1, st.target));
    return {
      range,
      drain: this.evaDrain,
      safe: EVA_RANGE_SAFE,
      max: EVA_RANGE_MAX,
      arrow: Math.atan2(c.x, c.y),
      holding: this.evaHolding,
      hold,
      atAirlock: range < EVA_AIRLOCK,
    };
  }

  private pushShip(rig: ShipRig): void {
    const dx = this.walker.x - rig.group.position.x;
    const dz = this.walker.z - rig.group.position.z;
    const hx = (rig.group.userData.hx as number) || 1.8;
    const hz = (rig.group.userData.hz as number) || 2.2;
    if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
      const px = hx - Math.abs(dx);
      const pz = hz - Math.abs(dz);
      if (px < pz) this.walker.x += Math.sign(dx || 1) * (px + 0.05);
      else this.walker.z += Math.sign(dz || 1) * (pz + 0.05);
    }
  }

  private updateCockpitCam(dt: number): void {
    const rig = this.phase.startsWith("surface") ? this.surfaceRig : this.padRig;
    if (!rig) return;
    if (this.input.pointerLocked) {
      this.lookX = THREE.MathUtils.clamp(this.lookX - this.clockMouse.x * 0.002, -0.5, 0.5);
      this.lookY = THREE.MathUtils.clamp(this.lookY - this.clockMouse.y * 0.002, -0.3, 0.35);
    }
    this.placeCockpitCamera(rig, dt, 1);
    this.audio.setThrottle(this.phase === "countdown" ? 0.4 : 0);
  }

  private updateCountdown(dt: number): void {
    this.count -= dt;
    const c = Math.ceil(this.count);
    if (c < this.lastBeep && c >= 0) {
      this.audio.countdown(c === 0);
      this.lastBeep = c;
      this.notifyNow = true;
    }
    this.throttle = this.count < 3 ? 0.75 : 0.4;
    this.audio.setThrottle(this.throttle);
    const rig = this.phase === "countdown" ? this.padRig : this.surfaceRig;
    if (rig) {
      this.glow(rig, this.throttle);
      if (this.count < 4) {
        this.burst(rig, 8);
        const L = Math.max(2, rig.half.z * rig.group.scale.x * 2); // vfx-polish-v1
        this.exhaust(rig, this.vp);
        this.forward(rig, this.vb).negate();
        this.vv.set(0, 0, 0);
        this.vfx.thrust(this.vp, this.vb, this.vv, this.throttle * 0.8, L, dt);
      }
      this.placeCockpitCamera(rig, dt, 1);
    }
    if (!this.reduce) this.trauma = Math.min(1, (this.trauma ?? 0) + dt * 0.4);
    if (this.count <= 0) this.beginLiftoff();
  }

  private trauma = 0;
  // vfx-polish-v1
  private vfx!: Vfx;
  private frameDt = 0.016;
  private readonly vp = new THREE.Vector3();
  private readonly vb = new THREE.Vector3();
  private readonly vg = new THREE.Vector3();
  private readonly vu = new THREE.Vector3();
  private readonly vv = new THREE.Vector3();

  private beginLiftoff(): void {
    const surface = this.phase === "surfaceCountdown";
    this.phase = surface ? "surfaceLiftoff" : "liftoff";
    const rig = surface ? this.surfaceRig : this.padRig;
    if (rig) this.baseY.set(rig, rig.group.position.y);
    this.liftY = 0;
    this.liftV = 2;
    this.camMode = "chase";
    this.applyHull();
    this.throttle = 1;
    this.save.stats.launches += 1;
    this.flash = 0.65;
    if (!this.reduce) this.trauma = 0.8;
    this.notifyNow = true;
  }

  private updateLiftoff(dt: number): void {
    const surface = this.phase === "surfaceLiftoff";
    const rig = surface ? this.surfaceRig : this.padRig;
    if (!rig) return;
    const upright = !surface && !!rig.group.userData.upright;
    this.liftV += (surface ? 6 : upright ? 7 + this.liftY * 0.18 : 9) * dt;
    this.liftY += this.liftV * dt;
    const base = this.baseY.get(rig) ?? rig.group.position.y;
    rig.group.position.y = base + this.liftY;
    // upright-turn-v1: old code spun the rocket around its own nose axis. Now: slow gravity turn away from the camera.
    if (upright) rig.group.quaternion.setFromAxisAngle(WORLD_X, -Math.min(0.5, this.liftY * 0.004)).multiply(UPRIGHT_Q);
    this.glow(rig, 1);
    this.burst(rig, upright ? 28 : 16);
    {
      // vfx-polish-v1: liftoff par asli aag ki lakeer
      const L = Math.max(2, rig.half.z * rig.group.scale.x * 2);
      this.exhaust(rig, this.vp);
      this.forward(rig, this.vb).negate();
      this.vv.set(0, this.liftV, 0);
      this.vfx.thrust(this.vp, this.vb, this.vv, 1, L, dt);
    }
    this.audio.setThrottle(1);
    if (!this.reduce) this.trauma = Math.min(1, this.trauma + dt);
    const back = upright
        ? this.v4.set(rig.group.position.x + 16, 3.5 + Math.min(this.liftY * 0.15, 18), rig.group.position.z + 20)
        : this.v4.set(rig.group.position.x + 8, rig.group.position.y + 4, rig.group.position.z + 10);
    this.camera.position.lerp(back, 1 - Math.exp(-3 * dt));
    this.camera.lookAt(rig.group.position);
    this.applyShake();
    if (this.liftY > (surface ? 28 : upright ? 130 : 36)) {
      if (surface) this.enterFlightFrom(this.surfaceBody);
      else this.enterFlightFrom("earth");
    }
  }

  private baseY = new WeakMap<ShipRig, number>();

  private enterFlightFrom(body: BodyId): void {
    if (body === "earth") this.tryEvent("first-launch");
    if (body === "moon" && this.save.flags.moonLanded) this.save.flags.returning = true;
    if (body === "mars") this.save.flags.returning = true;
    // bugfix-v1: jis planet se uth rahe ho agar wahi nav target tha, to diamond wapas usi planet ki taraf le jata tha
    // (gas giant par cloud cushion phir se land kara deta tha). Ab target khud Earth ho jata hai.
    const homeNav = body !== "earth" && DESTS[this.save.destination].body === body;
    if (homeNav) this.save.destination = "earth";
    const rig = this.ensureFlightRig();
    const origin = this.bodyPos.get(body)!;
    // land-anywhere-v1: lift off from the exact spot we touched down on; with no landing this session, the zone / pad.
    const spot = this.landed && this.landed.body === body && body !== "earth" ? this.landed.n : null; // earth-pad-fix-v1
    this.landed = null;
    const n = spot ? this.v2.copy(spot) : this.zoneNormalAt(body, body === "earth" ? 0 : this.landedZone, this.v2);
    this.pos().copy(origin).addScaledVector(n, BODIES[body].radius + 2.4);
    this.flightVel().copy(n).multiplyScalar(body === "earth" ? 5.2 : 3.2);
    this.orientShip(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
    this.resetFlightControls();
    this.phase = "flight";
    this.sinceLaunch = 0;
    this.camMode = "chase";
    this.throttle = 0.85;
    rig.group.position.copy(this.flightPos);
    rig.group.scale.setScalar(FLIGHT_SCALE);
    this.useScene(this.flightScene, "flight");
    this.attachPuffs(this.flightScene);
    this.applyHull();
    this.flash = 0.8;
    this.toast(
      body === "earth"
        ? "Tower clear. Pitch forward with ↓ and aim the nav cue."
        : (homeNav ? "Nav target: Earth. " : "") + "Climb clear of " + BODIES[body].name + " first, then turn to the nav diamond.",
    );
    this.notifyNow = true;
  }

  private flightPos = new THREE.Vector3();
  private flightV = new THREE.Vector3();

  // ---- eva-v1 (spacewalk) ----
  private evaPos = new THREE.Vector3();
  private evaVel = new THREE.Vector3();
  private evaYaw = 0;
  private evaDrain = 1;
  private evaLock = 0;
  private evaHitCd = 0;
  private evaHoldT = 0;
  private evaHolding = false;
  private alarmT = 0;
  private alarmLow = false;
  private alarmCheck = 0;
  private stationAlarm: THREE.PointLight | null = null;
  private stationAlarmMat: THREE.MeshBasicMaterial | null = null;
  private debrisGroup: THREE.Group | null = null;
  private debris: { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3 }[] = [];

  /** Fresh camera and steering state for every flight start, so a relaunch never inherits the last flight's offset. */
  private resetFlightControls(): void {
    this.ap = null; // autopilot-v1
    this.fcYaw = 0;
    this.fcPitch = 0;
    this.fcZoom = 1;
    this.fcHold = 0;
    this.steerSm = 0;
    this.pitchSm = 0;
    this.look = { dx: 0, dy: 0, zoom: 0, active: false, reset: false };
    this.input.resetLook();
  }

  private pos(): THREE.Vector3 {
    return this.flightPos;
  }

  private flightVel(): THREE.Vector3 {
    return this.flightV;
  }

  private updateFlight(dt: number): void {
    const rig = this.ensureFlightRig();
    this.sinceLaunch += dt;
    const bodyE = this.dominant();
    const altE = this.flightPos.distanceTo(this.bodyPos.get(bodyE)!) - BODIES[bodyE].radius;
    let steer = 0;
    let pitch = 0;
    if (this.input.steerOverride !== null) steer = this.input.steerOverride;
    else {
      if (this.input.held("KeyA") || this.input.held("ArrowLeft")) steer += 1;
      if (this.input.held("KeyD") || this.input.held("ArrowRight")) steer -= 1;
    }
    if (this.input.held("ArrowUp") || this.input.touch.pitchUp) pitch += 1;
    if (this.input.held("ArrowDown") || this.input.touch.pitchDown) pitch -= 1;
    if (!this.input.hasOverride) {
      if (this.input.touch.x < -0.25) steer += 1;
      if (this.input.touch.x > 0.25) steer -= 1;
    }
    steer = THREE.MathUtils.clamp(steer, -1, 1);
    pitch = THREE.MathUtils.clamp(pitch, -1, 1);
    if (this.input.pointerLocked) {
      steer += THREE.MathUtils.clamp(-this.clockMouse.x * this.save.settings.sens * 0.35, -1, 1);
      pitch += THREE.MathUtils.clamp(-this.clockMouse.y * this.save.settings.sens * 0.35, -1, 1);
    }
    // autopilot-v1: koi bhi steer / pitch / throttle input = pilot ne control le liya.
    const thrInput =
      this.input.held("KeyW") || this.input.held("KeyS") || (!this.input.hasOverride && Math.abs(this.input.touch.y) > 0.3);
    // cinema-v1: in travel mode the autopilot keeps the stick (the overlay is the only input).
    if (this.ap && !this.cinLive && (Math.abs(steer) > 0.05 || Math.abs(pitch) > 0.05 || thrInput)) {
      this.stopAutopilot("Autopilot off. You have control.");
    }
    const apOut = this.ap ? this.autopilotStep(rig, dt) : null;
    if (apOut) {
      steer = 0;
      pitch = 0;
    }
    // steer-fix-v1
    // Ship nose is local +Z and the chase cam sits behind it, so rotateY(+) swings the nose to screen-LEFT.
    // A / ArrowLeft (+steer) therefore uses rotateY(+).
    // easy-flight-v1: input smooth ramp hota hai (jhatka nahi), chhodte hi jaldi wapas, zameen ke paas turn dheema (precision).
    const kIn = Math.min(1, dt * 7);
    const kOut = Math.min(1, dt * 11);
    this.steerSm += (steer - this.steerSm) * (Math.abs(steer) > Math.abs(this.steerSm) ? kIn : kOut);
    this.pitchSm += (pitch - this.pitchSm) * (Math.abs(pitch) > Math.abs(this.pitchSm) ? kIn : kOut);
    const prec = THREE.MathUtils.clamp(0.55 + altE / 60, 0.55, 1);
    // arrow-pitch-v1: yaw ab "upar" (reference up) ke gird hota hai, ship ke apne Y ke gird nahi, to pitch ke baad turn ajeeb nahi hota.
    const refUp = this.referenceUp(this.sUp);
    rig.group.rotateOnWorldAxis(refUp, this.steerSm * 0.95 * prec * dt);
    // rotateX(+) swings the nose down, so ArrowUp (+pitch) uses rotateX(-).
    rig.group.rotateX(-this.pitchSm * 0.7 * prec * dt);
    const targetBank = -this.steerSm * 0.45; // rotateZ(+) banks right, so a left turn needs a negative bank
    this.bank += (targetBank - this.bank) * Math.min(1, dt * 4);
    this.stabilizeFlight(rig, refUp, dt);

    if (apOut) this.throttle += (apOut.throttle - this.throttle) * Math.min(1, dt * 4);
    if (this.input.held("KeyW") || (!this.input.hasOverride && this.input.touch.y > 0.3))
      this.throttle = Math.min(1, this.throttle + dt * 0.9);
    if (this.input.held("KeyS") || (!this.input.hasOverride && this.input.touch.y < -0.3))
      this.throttle = Math.max(0, this.throttle - dt * 1.6);

    const stats = this.stats();
    const locked = this.outOfRange();
    if (locked && !this.rangeLockToast) {
      this.rangeLockToast = true;
      this.audio.alarm();
      // playtest-v1: phone par Esc key nahi hoti
      this.toast(
        matchMedia("(pointer: coarse)").matches
          ? "Beyond certified range. Turn back towards Earth to get thrust, or Pause → Abort to Earth orbit."
          : "Beyond certified range. Turn back towards Earth to get thrust, or Esc → abort to Earth orbit.",
      );
    }
    if (!locked) this.rangeLockToast = false;
    // rangelock-v1: range lock mein bhi Earth ki taraf (wapas) thrust chalta hai. Sirf aur door jana band hai.
    this.forward(rig, this.v1);
    const pushOut = locked && this.v1.dot(this.flightPos) > 0;
    const rcs = this.input.held("Space") || this.input.touch.rcsUp;
    const rcsDn = this.input.held("ShiftLeft") || this.input.held("ShiftRight") || this.input.touch.rcsDown;
    let burn = 0;
    if (!pushOut && this.fuel > 0 && this.throttle > 0.02) burn += stats.burn * this.throttle * dt;
    if (this.fuel > 0 && (rcs || rcsDn)) burn += stats.burn * 0.35 * dt;
    this.fuel = Math.max(0, this.fuel - burn);
    if (this.fuel <= 0) this.throttle = 0;

    this.forward(rig, this.v1);
    const cap = this.speedCap();
    const speed = this.flightV.length();
    if (!pushOut && this.fuel > 0 && this.throttle > 0.02 && speed < cap) {
      this.flightV.addScaledVector(this.v1, stats.accel * this.throttle * dt);
    }
    // arcade-flight-v1: ship wahi jati hai jidhar naak hai. Raftar wahi rehti hai, sirf simt dheere dheere naak ki taraf mudti hai.
    // (Pehle turn karne par ship purani simt mein seedhi chalti rehti thi.) Range lock ya khali tank par yeh band.
    if (!pushOut && this.fuel > 0) {
      const sp = this.flightV.length();
      if (sp > 0.05) {
        const k = 1 - Math.exp(-ALIGN_RATE * dt);
        this.alignV.copy(this.v1).multiplyScalar(sp);
        this.flightV.lerp(this.alignV, k);
        const nl = this.flightV.length();
        if (nl > 1e-6) this.flightV.multiplyScalar(sp / nl);
      }
    }
    const up = this.outward(this.flightPos, this.dominant(), this.v2);
    if (rcs && this.fuel > 0) this.flightV.addScaledVector(up, 6.5 * dt);
    if (rcsDn && this.fuel > 0) this.flightV.addScaledVector(up, -6.5 * dt);
    this.gravity(this.flightPos, this.v3);
    this.flightV.addScaledVector(this.v3, dt);
    const body = this.dominant();
    const alt = this.flightPos.distanceTo(this.bodyPos.get(body)!) - BODIES[body].radius;
    const dens = BODIES[body].atmo > 0 ? THREE.MathUtils.clamp(1 - alt / BODIES[body].atmo, 0, 1) : 0;
    if (dens > 0) {
      const sp = this.flightV.length();
      const drag = dens * (0.25 + sp * 0.08);
      this.flightV.multiplyScalar(Math.max(0, 1 - drag * dt));
      const mat = this.heat.material as THREE.MeshBasicMaterial;
      mat.opacity = THREE.MathUtils.clamp((sp - 3) * dens * 0.25, 0, 0.7);
    } else (this.heat.material as THREE.MeshBasicMaterial).opacity = 0;

    const sp2 = this.flightV.length();
    if (sp2 > cap) this.flightV.multiplyScalar(Math.max(cap / sp2, 1 - dt * 0.85));
    this.updateAtmosphere(dt, body, alt, cap);
    if (apOut && apOut.brake > 0 && this.fuel > 0) {
      this.flightV.multiplyScalar(Math.max(0, 1 - apOut.brake * AP_BRAKE * dt));
      this.fuel = Math.max(0, this.fuel - stats.burn * 0.3 * apOut.brake * dt);
    }
    if (apOut) this.assistActive = false;
    else this.applyLandingAssist(dt, body, alt);
    if (BODIES[body].gas) this.cloudCushion(dt, body, alt);
    this.flightPos.addScaledVector(this.flightV, dt);
    this.flightStars?.position.copy(this.flightPos);
    this.resolveGround(body);
    rig.group.position.copy(this.flightPos);
    rig.group.quaternion.normalize();
    this.glow(rig, pushOut ? 0 : this.throttle);
    this.heat.position.copy(this.flightPos);
    // vfx-polish-v1: thruster lakeer, re-entry plasma, zameen ki dhool, speed dust, sitaron ki jhilmil
    {
      const L = Math.max(2, rig.half.z * rig.group.scale.x * 2);
      const thr = pushOut ? 0 : this.throttle;
      this.exhaust(rig, this.vp);
      this.forward(rig, this.vb).negate();
      this.vfx.thrust(this.vp, this.vb, this.flightV, thr, L, dt);
      if (dens > 0) {
        const heatI = (this.heat.material as THREE.MeshBasicMaterial).opacity / 0.7;
        this.forward(rig, this.vb);
        this.vp.copy(rig.group.position).addScaledVector(this.vb, L * 0.35);
        this.vfx.reentry(this.vp, this.flightV, heatI, L, dt);
      } else if (!this.reduce) {
        this.vfx.spaceDust(this.flightPos, this.flightV.length(), L, dt);
      }
      const near = 1 - Math.max(0, alt) / (L * 2.5 + 10);
      if (near > 0 && thr > 0.12) {
        this.outward(this.flightPos, body, this.vu);
        this.vg.copy(this.flightPos).addScaledVector(this.vu, -Math.max(0, alt) + 0.2);
        this.vfx.dust(this.vg, this.vu, near * thr, L, DUST[body] ?? DUST.earth, dt);
      }
      if (this.flightStars) {
        const sm = this.flightStars.material as THREE.PointsMaterial;
        sm.size = 1.4 * (1 + 0.07 * Math.sin(this.menuT * 1.9) + Math.min(1, this.flightV.length() / Math.max(1, cap)) * 0.35);
      }
    }
    if (alt < 8 && this.throttle > 0.35 && body === "earth") this.burst(rig, 6);
    this.audio.setThrottle(pushOut ? 0 : this.throttle);
    this.updateSunHazard(dt);
    this.life -= dt + this.sunHeat * 60 * dt;
    if (this.life <= 0) {
      this.life = 90;
      this.toast(this.sunKill ? "Overheated near the Sun. Auto-abort to Earth orbit." : "Life support exhausted.");
      this.sunKill = false;
      this.abortToOrbit();
      return;
    }
    this.trackMissions(dt);
    this.yaw = rig.group.rotation.y;
    this.speedAbs = this.flightV.length();
    this.updateFlightCam(dt, rig);
    this.updateBeaconScales();
    if (!this.reduce && this.sinceLaunch < 6) this.trauma = Math.max(this.trauma, 0.25);
    this.applyShake();
  }

  /**
   * arrow-pitch-v1: pitch ko +-FLIGHT_PITCH_LIMIT tak rokta hai, roll hata deta hai (ship ulti nahi hoti),
   * phir sirf dikhane ke liye bank wapas lagata hai.
   */
  private stabilizeFlight(rig: ShipRig, up: THREE.Vector3, dt: number): void {
    const f = this.forward(rig, this.sFwd);
    const s = THREE.MathUtils.clamp(f.dot(up), -1, 1);
    const pitch = Math.asin(s);
    const target = THREE.MathUtils.clamp(pitch, -FLIGHT_PITCH_LIMIT, FLIGHT_PITCH_LIMIT);
    const newPitch = pitch + (target - pitch) * Math.min(1, dt * 30);
    const head = this.sHead.copy(f).addScaledVector(up, -s);
    if (head.lengthSq() < 1e-6) {
      // bilkul seedha upar/neeche: heading ship ke apne "up" se nikalo
      head.set(0, 1, 0).applyQuaternion(rig.group.quaternion);
      head.addScaledVector(up, -head.dot(up));
      if (s > 0) head.negate();
      if (head.lengthSq() < 1e-6) head.set(1, 0, 0).applyQuaternion(rig.group.quaternion);
    }
    head.normalize();
    const fz = f.copy(up).multiplyScalar(Math.sin(newPitch)).addScaledVector(head, Math.cos(newPitch)).normalize();
    const x = this.sSide.crossVectors(up, fz);
    if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
    x.normalize();
    const y = head.crossVectors(fz, x).normalize();
    this.basis.makeBasis(x, y, fz);
    rig.group.quaternion.setFromRotationMatrix(this.basis);
    rig.group.rotateZ(this.bank);
  }

  /**
   * sun-hazard-v1: Sun ke qareeb garmi (life support tezi se girta hai), shake aur alarm; ek "solar wall" ship ko
   * Sun ke andar jaane nahi deti. Isliye Sun par landing / bohat qareeb jaana mumkin nahi.
   */
  private updateSunHazard(dt: number): void {
    const d = this.flightPos.distanceTo(SUN_POS);
    const heat = THREE.MathUtils.clamp((SUN_WARN - d) / (SUN_WARN - SUN_WALL), 0, 1);
    this.sunHeat = heat;
    this.sunToastT = Math.max(0, this.sunToastT - dt);
    if (heat <= 0) {
      this.sunKill = false;
      return;
    }
    if (heat > 0.5) this.sunKill = true;
    if (!this.reduce) this.trauma = Math.max(this.trauma, heat * 0.55);
    if (this.sunToastT <= 0) {
      this.sunToastT = 3.2;
      if (heat > 0.5) {
        this.audio.alarm();
        this.toast("DANGER: extreme solar heat. Turn away now!");
      } else this.toast("Solar heat rising. Life support draining, turn away from the Sun.");
    }
    if (d < SUN_WALL) {
      // wall: andar mat jaane do, ship ko bahar dhakelo aur inward speed khatam
      this.v3.copy(this.flightPos).sub(SUN_POS).normalize();
      this.flightPos.copy(SUN_POS).addScaledVector(this.v3, SUN_WALL);
      const inward = this.flightV.dot(this.v3);
      if (inward < 0) this.flightV.addScaledVector(this.v3, -inward);
      this.flightV.addScaledVector(this.v3, 6);
    }
  }

  private applyLandingAssist(dt: number, body: BodyId, alt: number): void {
    this.assistActive = false;
    const rig = this.flightRig;
    if (!rig || !this.save.settings.assist || this.fuel <= 0) return;
    if (alt > ASSIST_ALT || this.sinceLaunch < 8) return;
    if (BODIES[body].gas && alt > GAS_LAND.assistAlt) return; // gas-landing-v1 / gas-easy-v1: flyby ke waqt dakhal nahi, sirf cloud deck ke qareeb
    const up = this.aUp.copy(this.flightPos).sub(this.bodyPos.get(body)!).normalize();
    const climb = this.flightV.dot(up);
    if (climb > 0.5) return;
    this.assistActive = true;

    // easy-flight-v1: throttle chhodo to ship khud dheere dheere ruk'ti hai (hath me feel).
    if (this.throttle < 0.05) this.flightV.multiplyScalar(Math.max(0, 1 - 0.4 * dt));

    // Level the nose to the local horizon, stronger the closer we are to the ground.
    const t = 1 - Math.exp(-3 * THREE.MathUtils.clamp((ASSIST_ALT - alt) / 20, 0, 1) * dt);
    this.forward(rig, this.aFwd);
    this.aFwd.addScaledVector(up, -this.aFwd.dot(up));
    if (this.aFwd.lengthSq() > 0.01) {
      this.aFwd.normalize();
      this.aSide.crossVectors(up, this.aFwd).normalize();
      this.basis.makeBasis(this.aSide, up, this.aFwd);
      this.aQ.setFromRotationMatrix(this.basis);
      rig.group.quaternion.slerp(this.aQ, t);
      this.bank *= 1 - t;
    }

    // Cap descent and sideways speed as the ground gets closer. Braking burns a little fuel.
    const rate = Math.min(1, dt * 8);
    let braked = false;
    const maxDesc = ASSIST_DESC_MIN + alt * 0.18;
    if (-climb > maxDesc) {
      this.flightV.addScaledVector(up, (-maxDesc - climb) * rate);
      braked = true;
    }
    const maxDrift = ASSIST_DRIFT_MIN + alt * 0.16;
    const hv = this.aHoriz.copy(this.flightV).addScaledVector(up, -this.flightV.dot(up));
    const hs = hv.length();
    if (hs > maxDrift) {
      this.flightV.addScaledVector(hv, -(1 - maxDrift / hs) * rate);
      braked = true;
    }
    if (braked) this.fuel = Math.max(0, this.fuel - this.stats().burn * 0.25 * dt);
  }

  /** gas-easy-v1: gas giant ke cloud deck ke qareeb girti ship ko narmi se rok'ta hai (assist on ho ya off, fuel nahi lagta). */
  private cloudCushion(dt: number, body: BodyId, alt: number): void {
    if (alt > GAS_LAND.cushionAlt) return;
    const up = this.aUp.copy(this.flightPos).sub(this.bodyPos.get(body)!).normalize();
    const climb = this.flightV.dot(up);
    if (climb > 0.5) return; // upar ja rahe ho (takeoff): kuch mat karo
    const maxDown = GAS_LAND.cushionMin + Math.max(0, alt) * GAS_LAND.cushionSlope;
    if (-climb > maxDown) this.flightV.addScaledVector(up, (-maxDown - climb) * Math.min(1, dt * 6));
    const hv = this.aHoriz.copy(this.flightV).addScaledVector(up, -this.flightV.dot(up));
    const hs = hv.length();
    const maxSide = GAS_LAND.driftMin + Math.max(0, alt) * 0.45;
    if (hs > maxSide) this.flightV.addScaledVector(hv, -(1 - maxSide / hs) * Math.min(1, dt * 4));
  }

  /** Grade + stars + best score for a successful touchdown. Credits: grade bonus (as before) plus the Perfect Landing bonus. */
  private recordLanding(
    body: BodyId,
    descent: number,
    drift: number,
    fuelFrac: number,
    tiltDeg: number,
    centerFrac: number | null,
    zone: LandingZone | null,
  ): LandingResult {
    const assisted = this.save.settings.assist;
    descent = Math.max(descent, this.bounceDescent); // playtest-v1: bounce wali landing ko bounce ki speed se grade karo
    this.bounceDescent = 0;
    const { grade, bonus } = gradeLanding(descent, drift, fuelFrac, assisted, body);
    const rated = rateLanding({ descent, drift, tiltDeg, centerFrac, fuelFrac, assisted });
    const perfectBonus = rated.perfect ? LANDING_CFG.perfect.bonus : 0;
    this.save.credits += bonus + perfectBonus;
    const zoneId = zone ? zone.z.id : null;
    const keys = zoneId ? [body, zoneId] : [body];
    const newBest = updateBest(this.save.best, keys, rated.stars, rated.score);
    const rec = this.save.best[keys[keys.length - 1]!]!;
    let badgeNew = false;
    if (rated.perfect && !this.save.badges.includes(LANDING_CFG.perfect.badge)) {
      this.save.badges.push(LANDING_CFG.perfect.badge);
      badgeNew = true;
    }
    if (rated.stars === 1) haptic.warn();
    else haptic.success();
    const res: LandingResult = {
      id: ++this.landingId,
      body,
      bodyName: BODIES[body].name,
      zoneName: zone ? zone.z.name : null,
      grade,
      stars: rated.stars,
      perfect: rated.perfect,
      score: rated.score,
      descent: Math.max(0, descent),
      drift: Math.abs(drift),
      tiltDeg,
      centerPct: centerFrac === null ? null : Math.round(centerFrac * 100),
      fuelPct: Math.round(fuelFrac * 100),
      assisted,
      bonus,
      perfectBonus,
      badgeNew,
      newBest,
      bestStars: rec.stars,
      bestScore: rec.score,
    };
    this.landing = res;
    this.landingT = 9;
    this.persist(true);
    return res;
  }

  dismissLanding(): void {
    if (!this.landing) return;
    this.landing = null;
    this.notifyNow = true;
  }

  /** Share the last landing: Capacitor Share on the phone, Web Share in browsers, clipboard as the last resort. */
  shareLanding(): void {
    const r = this.landing;
    if (!r) return;
    void shareResult(shareText(r)).then((o) => {
      if (o === "copied") this.toast("Result copied to clipboard.");
      else if (o === "failed") this.toast("Could not share the result.");
    });
  }

  private resolveGround(body: BodyId): void {
    const def = BODIES[body];
    const center = this.bodyPos.get(body)!;
    const alt = this.flightPos.distanceTo(center) - def.radius;
    if (alt > 1.15) {
      if (alt > 8) this.bounceDescent = 0; // bounce ke baad door chale gaye: naya approach
      return;
    }
    const up = this.v4.copy(this.flightPos).sub(center).normalize();
    const climb = this.flightV.dot(up);
    // playtest-v1: zameen se door ja rahe ho (bounce ke baad ya takeoff): yeh landing nahi hai.
    // Pehle bounce ke agle frame mein "descent 0" wali perfect S landing ban jaati thi.
    if (climb > 0.3) return;
    const descent = -climb;
    const horiz = this.v5.copy(this.flightV).addScaledVector(up, -climb).length();
    // land-anywhere-v1: every spot on a solid planet is landable. A marked zone only tightens the limits (hard zones) and pays its bonus.
    const lz = this.landingZone(body, true);
    const zone = lz && lz.inside ? lz : null;
    const maxD = zone ? zone.z.maxDescent : def.gas ? GAS_LAND.maxDescent : FREE_LAND.maxDescent;
    const maxH = zone ? zone.z.maxDrift : def.gas ? GAS_LAND.maxDrift : FREE_LAND.maxDrift;
    if (def.gas ? descent > GAS_LAND.crashDescent || horiz > GAS_LAND.crashDrift : descent > 9 || horiz > 8) {
      // vfx-polish-v1: crash dhamaka + bhaari shake
      const crig = this.ensureFlightRig();
      this.vfx.explosion(this.flightPos, Math.max(2, crig.half.z * crig.group.scale.x * 2));
      if (!this.reduce) this.trauma = 1;
      this.v2.copy(up);
      this.flightPos.copy(center).addScaledVector(this.v2, def.radius + 14);
      this.flightV.copy(this.v2).multiplyScalar(2.2);
      this.orientShip(this.v2, new THREE.Vector3(0, 1, 0));
      this.fuel = Math.max(6, this.fuel - 10);
      this.audio.alarm();
      this.flash = 0.5;
      haptic.heavy();
      this.toast("Hard impact. Kill more speed before touchdown.");
      this.contracts.handle({ type: "crash", body });
      return;
    }
    if (descent < maxD && horiz < maxH) {
      const spot = up.clone();
      const fuelFrac = this.fuel / Math.max(1, this.stats().fuel);
      // landing-stars-v1: measure tilt and distance from the zone centre now, before enterPad/enterSurface move things around
      const shipUp = this.v1.set(0, 1, 0).applyQuaternion(this.ensureFlightRig().group.quaternion);
      const tiltDeg = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(shipUp.dot(up), -1, 1)));
      const centerFrac = zone ? zone.arc / (zone.z.radius * (this.save.settings.assist ? 1.5 : 1)) : null;
      this.audio.thud();
      if (!this.reduce) this.trauma = Math.max(this.trauma, 0.5); // vfx-polish-v1
      this.audio.setThrottle(0);
      this.throttle = 0;
      this.save.stats.landings += 1;
      if (body === "earth") {
        if (this.save.flags.returning) this.tryEvent("return-earth");
        this.save.flags.returning = false;
        this.life = this.stats().life;
        this.enterPad();
        this.toast(zone ? "Northline. Welcome down." : "Touchdown on Earth. Welcome down.");
      } else {
        if (body === "moon") {
          this.save.flags.moonLanded = true;
          this.tryEvent("lunar-landing");
        }
        if (body === "mars") this.tryEvent("mars-landing");
        // missions-guide-v1: gas giant side mission (jupiter-landing ...)
        if (def.gas) this.tryEvent(`${body}-landing`);
        // gas-landing-v1: cloud-deck touchdown on a gas giant
        if (def.gas) this.toast(`${def.name} cloud-deck touchdown. Egress when you're ready.`);
        this.life = this.stats().life;
        this.enterSurface(body, true);
        if (!def.gas) this.toast(`${def.name} touchdown. Egress when you're ready.`);
      }
      const lres = this.recordLanding(body, descent, horiz, fuelFrac, tiltDeg, centerFrac, zone);
      this.landed = { body, n: spot };
      this.landedZone = lz ? lz.i : 0;
      this.onZoneLanded(zone);
      this.contracts.handle({ type: "landed", body, zone: zone ? zone.z.id : null, stars: lres.stars });
      this.notifyNow = true;
      return;
    }
    // bounce: straight up from where we hit
    this.bounceDescent = Math.max(this.bounceDescent, descent);
    this.flightPos.copy(center).addScaledVector(up, def.radius + 1.4); // playtest-v1: 1.15 ki touchdown line se upar
    this.flightV.addScaledVector(up, descent + 1.5);
    this.flightV.multiplyScalar(0.45);
    haptic.warn();
    this.toast("Too fast. Hover and bleed speed before touchdown.");
  }

  /** playtest-v1: liftoff ki height (liftY) ko flight altitude mein badalne ka factor. Handoff par flight 2.4 se shuru hoti hai. */
  private liftToFlight(): number {
    if (this.phase !== "liftoff" && this.phase !== "surfaceLiftoff") return 1;
    const surface = this.phase === "surfaceLiftoff";
    const upright = !surface && !!this.ensureFlightRig().group.userData.upright;
    return 2.4 / (surface ? 28 : upright ? 130 : 36);
  }

  private trackMissions(dt: number): void {
    const earth = this.bodyPos.get("earth")!;
    const alt = this.flightPos.distanceTo(earth) - BODIES.earth.radius;
    const inBand = alt > 5.4 && alt < 18 && this.dominant() === "earth";
    if (inBand) this.orbitHold += dt;
    else {
      this.orbitHold = 0;
      this.orbitPaid = false;
    }
    if (this.orbitHold > 6 && !this.orbitPaid) {
      this.orbitPaid = true;
      this.tryEvent("reach-orbit");
    }
    const sd = this.flightPos.distanceTo(this.station);
    if (sd < 8 && this.flightV.length() < 8) {
      if (!this.stationPaid) {
        this.stationPaid = true;
        this.tryEvent("visit-station");
      }
    } else if (sd > 18) this.stationPaid = false;

    for (const id of BODY_IDS) {
      if (id === "earth") continue;
      const d = this.flightPos.distanceTo(this.bodyPos.get(id)!);
      const key = id;
      if (d < BODIES[id].soi) {
        if (!this.inside.has(key)) {
          this.inside.add(key);
          this.toast(`${BODIES[id].name} sphere of influence.`);
          if (id === "moon") this.tryEvent("travel-moon");
          if (id === "mars") this.tryEvent("mars-transfer");
        }
      } else if (d > BODIES[id].soi * 1.35) this.inside.delete(key);
      if (BODIES[id].gas) {
        const b = this.beacons.get(id);
        if (!b) continue;
        const bd = this.flightPos.distanceTo(b);
        if (bd < 8) {
          if (!this.flyPaid.has(id)) {
            this.flyPaid.add(id);
            const fm = id === "jupiter" ? "jupiter-flyby" : id === "saturn" ? "saturn-flyby" : id === "uranus" ? "uranus-survey" : "neptune-survey";
            this.tryEvent(fm);
            // bugfix-v1: pichla mission baqi ho to beacon chup chap "logged" kehta tha aur mission nahi milta tha.
            this.toast(this.blockedText(fm) ?? `${BODIES[id].name} beacon logged.`);
          }
        } else if (bd > 18) this.flyPaid.delete(id);
      }
    }
    // deep-space-v1: beyond-Neptune gates are beacon only. Pass within 8 su to log the gate's mission (same rule as the gas beacons).
    for (const id of DEEP_IDS) {
      const b = this.beacons.get(id);
      if (!b) continue;
      const bd = this.flightPos.distanceTo(b);
      if (bd < 8) {
        if (!this.flyPaid.has(id)) {
          this.flyPaid.add(id);
          const m = MISSIONS.find((x) => x.dest === id);
          if (m) this.tryEvent(m.id);
          this.toast((m && this.blockedText(m.id)) ?? DESTS[id].name + " beacon logged.");
        }
      } else if (bd > 18) this.flyPaid.delete(id);
    }
  }

  /** bugfix-v1: "Finish X first" jab mission ka pichla mission abhi baqi ho. Null = mission khula hai. */
  private blockedText(id: string): string | null {
    const def = MISSIONS.find((m) => m.id === id);
    if (!def?.requires || this.save.done.includes(def.requires)) return null;
    const req = MISSIONS.find((m) => m.id === def.requires);
    return `Beacon logged, but "${def.name}" counts only after "${req?.name ?? def.requires}".`;
  }

  private tryEvent(id: string): void {
    const def = MISSIONS.find((m) => m.id === id);
    if (!def) return;
    if (def.requires && !this.save.done.includes(def.requires)) return;
    if (!this.save.done.includes(id)) {
      this.save.done.push(id);
      this.save.credits += def.reward;
      const unlock = def.unlocks ? ` ${SHIPS[def.unlocks].name} is now for sale in the garage.` : "";
      this.modalQ.push({ title: def.name, text: def.brief + unlock, reward: def.reward });
      this.audio.beep(660, 0.12, "triangle", 0.06);
      this.audio.beep(990, 0.18, "triangle", 0.05);
      this.replayAt.set(id, this.menuT + 50);
    } else {
      if ((this.replayAt.get(id) ?? 0) > this.menuT) return;
      this.replayAt.set(id, this.menuT + 50);
      const pay = Math.round(def.reward * 0.6);
      this.save.credits += pay;
      this.toast(`Replay cleared. +${pay} cr`);
    }
    this.persist(true);
    this.notifyNow = true;
  }

  /** free-cam-v1 input + auto-recenter. Shared by the flight camera and the EVA camera (Phase 1 free camera, not rebuilt). */
  private stepFreeCam(dt: number): void {
    const set = this.save.settings;
    const L = this.look;
    const px = 0.0055 * (set.lookSens || 1);
    if (L.dx || L.dy) {
      this.fcYaw += L.dx * px;
      this.fcPitch = THREE.MathUtils.clamp(this.fcPitch + L.dy * px, -0.62, 1.03);
    }
    if (L.zoom) this.fcZoom *= Math.exp(-L.zoom * 0.006);
    if (this.frameWheel) this.fcZoom *= Math.exp(this.frameWheel * 0.0012);
    this.fcZoom = THREE.MathUtils.clamp(this.fcZoom, 0.5, 2.4);
    // freecam-hold-v1: pehle ungli hat'te hi camera foran wapas aa jati thi. Ab FREE_CAM_HOLD second ruk'ti hai,
    // double tap par foran wapas, aur "Camera lock" setting mein kabhi khud wapas nahi aati.
    if (L.reset) this.fcSnap = true;
    if (L.active && (L.dx || L.dy || L.zoom)) this.fcSnap = false;
    if (L.active) this.fcHold = FREE_CAM_HOLD;
    else if (this.frameWheel) this.fcHold = FREE_CAM_HOLD;
    else this.fcHold = Math.max(0, this.fcHold - dt);
    if (!L.active && (this.fcSnap || (this.fcHold <= 0 && !set.camLock))) {
      this.fcYaw = THREE.MathUtils.euclideanModulo(this.fcYaw + Math.PI, Math.PI * 2) - Math.PI;
      const k = 1 - Math.exp(-dt / (this.fcSnap ? 0.15 : 0.7));
      this.fcYaw -= this.fcYaw * k;
      this.fcPitch -= this.fcPitch * k;
      this.fcZoom += (1 - this.fcZoom) * k;
      if (Math.abs(this.fcYaw) + Math.abs(this.fcPitch) + Math.abs(this.fcZoom - 1) < 0.01) {
        this.fcSnap = false;
        this.fcHold = 0;
      }
    }
  }

  private updateFlightCam(dt: number, rig: ShipRig): void {
    if (this.camMode === "cockpit") {
      this.placeCockpitCamera(rig, dt, FLIGHT_SCALE);
      return;
    }
    this.forward(rig, this.v1);
    const up = this.v2.set(0, 1, 0).applyQuaternion(rig.group.quaternion);
    // free-cam-v1: drag/swipe = orbit the ship, pinch/wheel = zoom, release = glide back to the chase view (~0.6s).
    // Pure camera work: it never touches steering, throttle or the ship.
    this.stepFreeCam(dt);
    const L = this.look;
    const R0 = Math.hypot(7.5, 2.1) * this.fcZoom;
    const pa = Math.atan2(2.1, 7.5) + this.fcPitch;
    const cp = Math.cos(pa);
    this.v4
      .set(Math.sin(this.fcYaw) * cp * R0, Math.sin(pa) * R0, -Math.cos(this.fcYaw) * cp * R0)
      .applyQuaternion(this.sQ.copy(rig.group.quaternion).multiply(this.sRoll.set(0, 0, Math.sin(-this.bank / 2), Math.cos(-this.bank / 2))))
      .add(this.flightPos);
    // keep the camera out of the ground / planet
    const fb = this.dominant();
    const fc = this.bodyPos.get(fb)!;
    const minR = BODIES[fb].radius + 0.9;
    this.v3.copy(this.v4).sub(fc);
    const fl = this.v3.length();
    if (fl < minR) this.v4.copy(fc).addScaledVector(this.v3, minR / Math.max(fl, 1e-4));
    const off = Math.abs(this.fcYaw) + Math.abs(this.fcPitch) + Math.abs(this.fcZoom - 1) > 0.02;
    const rate = L.active || this.fcHold > 0 || off ? 12 : 4;
    this.camera.position.lerp(this.v4, 1 - Math.exp(-rate * dt));
    const kf = THREE.MathUtils.clamp(Math.abs(this.fcYaw) / 0.7 + Math.abs(this.fcPitch) / 0.5, 0, 1);
    this.v5.copy(this.flightPos).addScaledVector(this.v1, 3 * (1 - kf));
    // arrow-pitch-v1: camera ka horizon hamesha "upar" rahe; lookAt ke baad default up wapas, taake baaki modes na bigdein.
    this.camera.up.copy(this.referenceUp(this.sUp));
    this.camera.lookAt(this.v5);
    this.camera.up.set(0, 1, 0);
  }

  private placeCockpitCamera(rig: ShipRig, dt: number, scale: number): void {
    rig.group.updateMatrixWorld(true);
    if (rig.group.userData.upright) {
      // launch cam: pad se thori door, ground level, rocket ki taraf
      const p = rig.group.position;
      this.v1.set(p.x + 12, 2.4, p.z + 15);
      this.v2.set(p.x, p.y + 0.6, p.z);
      this.camera.position.lerp(this.v1, 1 - Math.exp(-3 * dt));
      this.camera.lookAt(this.v2);
      return;
    }
    this.v1.copy(rig.cockpitPos).multiplyScalar(scale).applyQuaternion(rig.group.quaternion).add(rig.group.position);
    this.v2.copy(rig.lookPos).multiplyScalar(scale).applyQuaternion(rig.group.quaternion).add(rig.group.position);
    this.v3.set(this.lookX, this.lookY, 0).applyQuaternion(rig.group.quaternion);
    this.v2.add(this.v3);
    this.camera.position.lerp(this.v1, 1 - Math.exp(-10 * dt));
    this.camera.lookAt(this.v2);
  }

  private applyShake(): void {
    if (this.trauma <= 0 || this.reduce) return;
    const s = this.trauma * this.trauma;
    this.camera.position.x += (Math.random() - 0.5) * s * 0.35;
    this.camera.position.y += (Math.random() - 0.5) * s * 0.35;
    // vfx-polish-v1: halka roll + decay ab frame-rate par nirbhar nahi (dt se)
    this.camera.rotateZ((Math.random() - 0.5) * s * 0.05);
    this.trauma = Math.max(0, this.trauma - 0.8 * this.frameDt);
  }

  private forward(rig: ShipRig, out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, 0, 1).applyQuaternion(rig.group.quaternion);
  }

  private orientShip(forward: THREE.Vector3, upHint: THREE.Vector3): void {
    const rig = this.ensureFlightRig();
    const z = this.v1.copy(forward).normalize();
    const x = this.v3.crossVectors(upHint, z);
    if (x.lengthSq() < 1e-8) {
      this.v4.set(1, 0, 0);
      x.crossVectors(this.v4, z);
    }
    x.normalize();
    const y = this.v4.crossVectors(z, x).normalize();
    this.basis.makeBasis(x, y, z);
    rig.group.quaternion.setFromRotationMatrix(this.basis);
    this.bank = 0;
  }

  private levelShip(noseUp: boolean): void {
    const rig = this.flightRig;
    if (!rig) return;
    this.forward(rig, this.v1);
    const up = this.referenceUp(this.v2);
    const flat = this.v3.copy(this.v1).addScaledVector(up, -this.v1.dot(up));
    if (flat.lengthSq() < 0.04) {
      this.v4.set(1, 0, 0);
      flat.crossVectors(up, this.v4);
    }
    flat.normalize();
    const z = noseUp ? flat.multiplyScalar(0.45).add(up).normalize() : flat;
    this.orientShip(z, up);
  }

  private orientFlat(obj: THREE.Object3D, fx: number, fz: number): void {
    this.v1.set(fx, 0, fz);
    if (this.v1.lengthSq() < 1e-6) return;
    this.v1.normalize();
    this.v2.set(0, 1, 0);
    this.v3.crossVectors(this.v2, this.v1).normalize();
    this.basis.makeBasis(this.v3, this.v2, this.v1);
    obj.quaternion.setFromRotationMatrix(this.basis);
  }

  private gravity(pos: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0, 0);
    for (const id of BODY_IDS) {
      const c = this.bodyPos.get(id)!;
      this.v4.copy(pos).sub(c);
      const r = this.v4.length();
      const body = BODIES[id];
      const infl = body.radius * 4.8;
      if (r < 0.2 || r > infl) continue;
      const fall = (body.radius / r) ** 2;
      const fade = 1 - THREE.MathUtils.clamp((r - body.radius) / (infl - body.radius), 0, 1);
      const strength = body.g * fall * (0.35 + 0.65 * fade);
      out.addScaledVector(this.v4, -strength / r);
    }
    return out;
  }

  private dominant(): BodyId {
    let best: BodyId = "earth";
    let score = Infinity;
    for (const id of BODY_IDS) {
      const d = this.flightPos.distanceTo(this.bodyPos.get(id)!);
      const s = d / BODIES[id].soi;
      if (s < score) {
        score = s;
        best = id;
      }
    }
    return best;
  }

  private outward(pos: THREE.Vector3, id: BodyId, out: THREE.Vector3): THREE.Vector3 {
    return out.copy(pos).sub(this.bodyPos.get(id)!).normalize();
  }

  private referenceUp(out: THREE.Vector3): THREE.Vector3 {
    const id = this.dominant();
    const d = this.flightPos.distanceTo(this.bodyPos.get(id)!);
    if (d < BODIES[id].soi * 1.8) return this.outward(this.flightPos, id, out);
    return out.set(0, 1, 0);
  }

  private altitude(): number {
    const id = this.dominant();
    return this.flightPos.distanceTo(this.bodyPos.get(id)!) - BODIES[id].radius;
  }

  private climbRate(): number {
    const id = this.dominant();
    const up = this.outward(this.flightPos, id, this.v5);
    return this.flightV.dot(up);
  }

  private velLen(): number {
    return this.flightV.length();
  }

  private speedCap(): number {
    return this.stats().speed * cruiseMultiplier(this.flightPos.length());
  }

  private outOfRange(): boolean {
    return this.flightPos.length() > this.stats().range;
  }

  private zoneNormal(id: BodyId, out: THREE.Vector3): THREE.Vector3 {
    if (id === "earth") return out.copy(PAD);
    return out.copy(this.bodyPos.get(id)!).normalize().multiplyScalar(-1);
  }

  // ---- planet-zones-v1 -------------------------------------------------------------
  private zoneNormalAt(id: BodyId, i: number, out: THREE.Vector3): THREE.Vector3 {
    const n = this.zoneNs.get(id)?.[i];
    return n ? out.copy(n) : this.zoneNormal(id, out);
  }

  private buildZoneNormals(): void {
    for (const id of BODY_IDS) {
      const base = this.zoneNormal(id, new THREE.Vector3());
      const rad = BODIES[id].radius;
      const t1 = new THREE.Vector3().crossVectors(base, new THREE.Vector3(0, 1, 0));
      if (t1.lengthSq() < 1e-4) t1.crossVectors(base, new THREE.Vector3(1, 0, 0));
      t1.normalize();
      const t2 = new THREE.Vector3().crossVectors(base, t1).normalize();
      this.zoneNs.set(
        id,
        PLANETS[id].zones.map((z) => {
          if (z.arc <= 0) return base.clone();
          const a = z.arc / rad;
          const az = THREE.MathUtils.degToRad(z.az);
          const dir = t1.clone().multiplyScalar(Math.cos(az)).addScaledVector(t2, Math.sin(az));
          return base.clone().multiplyScalar(Math.cos(a)).addScaledVector(dir, Math.sin(a)).normalize();
        }),
      );
    }
  }

  /** Surface distance from the point under the ship to zone i. Uses its own scratch vectors. */
  private zoneArcAt(body: BodyId, i: number): number {
    this.zA.copy(this.flightPos).sub(this.bodyPos.get(body)!).normalize();
    return this.zoneNormalAt(body, i, this.zB).angleTo(this.zA) * BODIES[body].radius;
  }

  private zoneFound(body: BodyId, i: number): boolean {
    return i === 0 || this.save.zonesFound.includes(PLANETS[body].zones[i]!.id);
  }

  private landingZone(body: BodyId, assist: boolean): LandingZone | null {
    const zones = PLANETS[body].zones;
    if (!zones.length) return null;
    const mul = assist && this.save.settings.assist ? 1.5 : 1;
    let bi = 0;
    let bm = Infinity;
    let ba = 0;
    for (let i = 0; i < zones.length; i++) {
      const a = this.zoneArcAt(body, i);
      const m = a - zones[i]!.radius;
      if (m < bm) {
        bm = m;
        bi = i;
        ba = a;
      }
    }
    const z = zones[bi]!;
    return { i: bi, z, arc: ba, inside: ba < z.radius * mul };
  }

  private onZoneLanded(lz: LandingZone | null): void {
    if (!lz) return;
    this.landedZone = lz.i;
    const z = lz.z;
    if (lz.i > 0 && !this.save.zonesFound.includes(z.id)) this.save.zonesFound.push(z.id);
    if (z.reward > 0 && !this.save.zonesClaimed.includes(z.id)) {
      this.save.zonesClaimed.push(z.id);
      this.save.credits += z.reward;
      this.modalQ.push({
        kicker: KIND_LABEL[z.kind] + " ZONE",
        title: z.name,
        text:
          z.kind === "bonus"
            ? "Bonus landing zone secured. Survey teams pay extra for this one."
            : "Hard landing zone cleared. The first touchdown here pays a bonus.",
        reward: z.reward,
      });
    }
    this.persist(true);
  }

  private updateAtmosphere(dt: number, body: BodyId, alt: number, cap: number): void {
    const cfg = PLANETS[body];
    const inNow = this.atmoBody === body ? alt < cfg.boundary * 1.05 : alt < cfg.boundary;
    if (inNow) {
      const depth = THREE.MathUtils.clamp(1 - alt / cfg.boundary, 0, 1);
      this.atmoDepth += (depth - this.atmoDepth) * Math.min(1, dt * 3);
      if (this.atmoBody !== body) {
        this.atmoBody = body;
        this.scanT = 1.2;
        if (this.sinceLaunch > 2.5) {
          // gas-easy-v1: gas giant par pehli baar andar aate hi chhota sa tip
          this.toast(
            "Entering " + BODIES[body].name + " " + cfg.label + (BODIES[body].gas ? ". Nose up and ease down, the clouds cushion you." : ""),
          );
          this.audio.ui();
          haptic.tap();
        }
      }
      // gentle slowdown inside the boundary (never below 70% of the normal cap, so leaving is always possible)
      const lim = cap * (1 - 0.3 * this.atmoDepth);
      const s = this.flightV.length();
      if (s > lim) this.flightV.multiplyScalar(Math.max(lim / s, 1 - dt * 0.6));
      if (Math.abs(this.atmoDepth - this.atmoAud) > 0.04) {
        this.atmoAud = this.atmoDepth;
        this.audio.setAtmo(this.atmoDepth);
      }
      if (cfg.zones.length > 1) {
        this.scanT -= dt;
        this.scanCool = Math.max(0, this.scanCool - dt);
        if (this.scanT <= 0) {
          this.scanT = cfg.scanEvery;
          this.pingScanner(body, false);
        }
      }
    } else if (this.atmoBody) {
      if (this.sinceLaunch > 2.5) this.toast("Leaving " + BODIES[this.atmoBody].name + " " + PLANETS[this.atmoBody].label + ". Scanner offline.");
      this.atmoBody = null;
      this.atmoDepth = 0;
      this.atmoAud = 0;
      this.audio.setAtmo(0);
    }
    this.updateZoneRings(body);
  }

  /** Manual scanner ping (R key / SCAN button). */
  scanNow(): void {
    if (this.phase !== "flight") return;
    const body = this.atmoBody;
    if (!body || PLANETS[body].zones.length < 2) {
      this.toast("Scanner needs a landable planet. Fly into its atmosphere.");
      return;
    }
    if (this.scanCool > 0) return;
    this.scanCool = 1.5;
    this.scanT = PLANETS[body].scanEvery;
    this.pingScanner(body, true);
  }

  private pingScanner(body: BodyId, manual: boolean): void {
    const cfg = PLANETS[body];
    const fresh: string[] = [];
    cfg.zones.forEach((z, i) => {
      if (this.zoneFound(body, i)) return;
      if (this.zoneArcAt(body, i) <= cfg.scanRange) {
        this.save.zonesFound.push(z.id);
        fresh.push(z.name + " (" + KIND_LABEL[z.kind] + ")");
      }
    });
    this.audio.scan();
    if (fresh.length) {
      this.toast("Landing zone found: " + fresh.join(", "));
      haptic.success();
      this.persist(true);
    } else if (manual) this.toast("Scan complete. No new zones in range. Move over fresh ground.");
    this.notifyNow = true;
  }

  private updateZoneRings(body: BodyId): void {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.006);
    for (const r of this.zoneRings) {
      const zones = PLANETS[r.body].zones;
      const show = r.body === body && zones.length > 1 && this.zoneFound(r.body, r.idx);
      r.mesh.visible = show;
      if (!show) continue;
      const z = zones[r.idx]!;
      const near = this.zoneArcAt(body, r.idx) < z.radius * 2.5;
      r.mat.color.setHex(near ? 0x4ade80 : ZONE_COLORS[z.kind]);
      r.mat.opacity = near ? 0.6 + 0.35 * pulse : 0.55;
    }
  }

  private buildZoneRings(scene: THREE.Scene): void {
    this.zoneRings = [];
    for (const id of BODY_IDS) {
      const def = BODIES[id];
      PLANETS[id].zones.forEach((z, i) => {
        if (PLANETS[id].zones.length < 2) return;
        const mat = new THREE.MeshBasicMaterial({
          color: ZONE_COLORS[z.kind],
          transparent: true,
          opacity: 0.55,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(this.sphereRing(def.radius + 0.12, z.radius, z.radius * 0.84), mat);
        mesh.position.copy(this.bodyPos.get(id)!);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.zoneNs.get(id)![i]!);
        mesh.visible = false;
        scene.add(mesh);
        this.zoneRings.push({ body: id, idx: i, mesh, mat });
      });
    }
  }

  /** Flat-looking ring that hugs the sphere (built around +Z, then rotated onto the zone normal). */
  private sphereRing(rad: number, outer: number, inner: number): THREE.BufferGeometry {
    const seg = 40;
    const ao = outer / rad;
    const ai = inner / rad;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k < seg; k++) {
      const th = (k / seg) * Math.PI * 2;
      const c = Math.cos(th);
      const s = Math.sin(th);
      pos.push(rad * Math.sin(ao) * c, rad * Math.sin(ao) * s, rad * Math.cos(ao));
      pos.push(rad * Math.sin(ai) * c, rad * Math.sin(ai) * s, rad * Math.cos(ai));
    }
    for (let k = 0; k < seg; k++) {
      const a = k * 2;
      const b = ((k + 1) % seg) * 2;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    return g;
  }

  private zoneSnap(): Snap["zones"] {
    const body = this.atmoBody;
    if (this.phase !== "flight" || !body) return null;
    const zones = PLANETS[body].zones;
    if (zones.length < 2) return null;
    let found = 0;
    let bi = -1;
    let ba = Infinity;
    for (let i = 0; i < zones.length; i++) {
      if (!this.zoneFound(body, i)) continue;
      found++;
      const a = this.zoneArcAt(body, i);
      if (a < ba) {
        ba = a;
        bi = i;
      }
    }
    // contracts-v1: a landAtZone objective pins its zone as the HUD target (once it has been found).
    const hint = this.contracts.hintZones();
    if (hint.length) {
      const hi = zones.findIndex((z) => hint.includes(z.id));
      if (hi >= 0 && this.zoneFound(body, hi)) {
        bi = hi;
        ba = this.zoneArcAt(body, hi);
      }
    }
    let target: NonNullable<Snap["zones"]>["target"] = null;
    if (bi >= 0) {
      const z = zones[bi]!;
      const w = this.bodyPos.get(body)!.clone().addScaledVector(this.zoneNormalAt(body, bi, new THREE.Vector3()), BODIES[body].radius + 0.2);
      const c = w.clone().applyMatrix4(this.camera.matrixWorldInverse);
      target = {
        name: z.name,
        kind: z.kind,
        dist: this.flightPos.distanceTo(w),
        angle: Math.atan2(c.x, c.y),
        near: ba < z.radius * 2.5,
        inside: ba < z.radius,
      };
    }
    return { found, total: zones.length, scanIn: Math.max(0, this.scanT), target };
  }

  private zoneArc(id: BodyId): number {
    const up = this.outward(this.flightPos, id, this.v5);
    const n = this.zoneNormal(id, this.v4);
    return n.angleTo(up) * BODIES[id].radius;
  }

  private inEnvelope(): boolean {
    if (this.phase !== "flight") return false;
    const id = this.dominant();
    const alt = this.altitude();
    if (alt > 14) return false;
    const descent = -this.climbRate();
    const up = this.outward(this.flightPos, id, this.v5);
    const climb = this.flightV.dot(up);
    const horiz = this.v4.copy(this.flightV).addScaledVector(up, -climb).length();
    const lz = this.landingZone(id, false);
    const zone = lz && lz.inside ? lz : null;
    return (
      descent < (zone ? zone.z.maxDescent : FREE_LAND.maxDescent) &&
      descent > -2 &&
      horiz < (zone ? zone.z.maxDrift : FREE_LAND.maxDrift)
    );
  }

  // phone-fix-waypoint-v1
  projectTarget(): { x: number; y: number; cx: number; cy: number; behind: boolean; dist: number } | null {
    if (this.screen !== "play" || this.phase !== "flight") return null;
    const target = this.targetPoint(new THREE.Vector3());
    const dist = this.pos().distanceTo(target);
    const cam = target.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const ndc = target.clone().project(this.camera);
    return { x: ndc.x, y: ndc.y, cx: cam.x, cy: cam.y, behind: cam.z > 0, dist };
  }

  private targetPoint(out: THREE.Vector3, dest: DestId = this.save.destination): THREE.Vector3 {
    if (dest === "station") return out.copy(this.station);
    if (dest === "orbit") return out.copy(PAD).multiplyScalar(BODIES.earth.radius + 8);
    if (dest === "earth") return out.copy(PAD).multiplyScalar(BODIES.earth.radius);
    const id = dest as BodyId;
    return out.copy(this.beacons.get(id) ?? this.bodyPos.get(id)!);
  }

  private stats() {
    return shipStats(this.save.selected, this.save.upgrades[this.save.selected]);
  }

  private glow(rig: ShipRig, throttle: number): void {
    for (const f of rig.flames) {
      if (f.userData.base == null) f.userData.base = f.scale.x || 1;
      const base = f.userData.base as number;
      f.visible = throttle > 0.04;
      f.scale.setScalar(base * (0.3 + throttle * 1.7));
    }
    rig.light.intensity = throttle * 8;
  }

  private burst(rig: ShipRig, n: number): void {
    this.exhaust(rig, this.v5);
    for (let i = 0; i < n; i++) this.emitPuff(this.v5, this.phase === "flight" ? 1 : 4);
  }

  private exhaust(rig: ShipRig, out: THREE.Vector3): THREE.Vector3 {
    this.forward(rig, out);
    out.multiplyScalar(-rig.half.z * rig.group.scale.x * 0.85);
    out.add(rig.group.position);
    return out;
  }

  private applyHull(): void {
    const inside =
      this.camMode === "cockpit" &&
      (this.phase === "cockpit" ||
        this.phase === "countdown" ||
        this.phase === "flight" ||
        this.phase === "surfaceCockpit" ||
        this.phase === "surfaceCountdown");
    const rig =
      this.phase === "flight"
        ? this.flightRig
        : this.phase.startsWith("surface")
          ? this.surfaceRig
          : this.padRig;
    if (!rig) return;
    const showInside = inside && !(rig === this.padRig && !!rig.group.userData.upright);
    for (const h of rig.hull) h.visible = !showInside;
    rig.interior.visible = showInside;
    this.astro.group.visible = this.phase === "pad" || this.phase === "surface";
  }

  private enterPad(): void {
    this.ap = null; // autopilot-v1
    this.cleanupEva();
    this.phase = "pad";
    this.camMode = "chase";
    this.throttle = 0;
    this.audio.setThrottle(0);
    this.mountPadShip();
    this.walker.x = 9;
    this.walker.z = 7;
    this.walker.y = 0;
    this.walker.vy = 0;
    this.walker.speed = 0;
    if (this.padRig) {
      const h = this.hatchWorld(this.padRig, this.v1);
      const dx = h.x - this.walker.x;
      const dz = h.z - this.walker.z;
      this.walker.yaw = Math.atan2(-dx, -dz);
    }
    this.ox = 100;
    this.lamp.intensity = 0;
    this.astro.group.visible = true;
    this.padScene.add(this.astro.group);
    this.screen = "play";
    this.useScene(this.padScene, "pad");
    this.attachPuffs(this.padScene);
    this.applyHull();
    this.life = Math.max(this.life, this.stats().life);
  }

  private enterSurface(body: BodyId, fresh: boolean): void {
    this.ap = null; // autopilot-v1
    this.surfaceBody = body === "earth" ? "moon" : body;
    const sdef = BODIES[this.surfaceBody];
    const kind: "moon" | "mars" | "cloud" = sdef.gas ? "cloud" : this.surfaceBody === "mars" ? "mars" : "moon";
    if (this.surfaceScene) {
      this.surfaceScene.remove(this.astro.group);
      this.disposeScene(this.surfaceScene);
    }
    this.surfaceScene = new THREE.Scene();
    // gas-landing-v1: cloud deck ka fog + aasman us planet ke rang ka
    const cloudCol = new THREE.Color(sdef.color).multiplyScalar(0.55);
    this.surfaceScene.fog = new THREE.FogExp2(
      kind === "moon" ? 0x07080c : kind === "cloud" ? cloudCol.getHex() : 0x8a5344,
      kind === "moon" ? 0.012 : kind === "cloud" ? 0.02 : 0.016,
    );
    if (kind === "cloud") this.surfaceScene.background = cloudCol;
    this.terrain = buildTerrain(kind, this.assets, kind === "cloud" ? this.surfaceBody : undefined);
    this.surfaceScene.add(this.terrain.group);
    if (kind === "moon") {
      this.surfaceScene.add(buildStars(1200, 80, 160));
      const earth = new THREE.Mesh(
        new THREE.SphereGeometry(14, 32, 24),
        new THREE.MeshStandardMaterial({ map: this.assets.earth, roughness: 0.7 }),
      );
      earth.position.set(-50, 28, -70);
      this.surfaceScene.add(earth);
      const sun = new THREE.DirectionalLight(0xfff4e8, 2.1);
      sun.position.set(20, 24, 10);
      sun.castShadow = this.save.settings.quality !== "low";
      this.surfaceScene.add(sun);
      this.surfaceScene.add(new THREE.HemisphereLight(0xb9c6d6, 0x22262c, 0.35));
    } else {
      const sun = new THREE.DirectionalLight(kind === "cloud" ? new THREE.Color(sdef.color).lerp(new THREE.Color(0xffffff), 0.55).getHex() : 0xffd2b0, 2);
      sun.position.set(16, 22, 8);
      sun.castShadow = this.save.settings.quality !== "low";
      this.surfaceScene.add(sun);
      this.surfaceScene.add(new THREE.AmbientLight(0xffc8a8, 0.25));
    }
    this.surfaceRig = buildShip(this.save.selected, this.assets, this.lookFor(this.save.selected));
    this.seat(this.surfaceRig, 0, 0, this.terrain.heightAt(0, 0));
    this.surfaceScene.add(this.surfaceRig.group);
    this.surfaceScene.add(this.astro.group);
    const h = this.hatchWorld(this.surfaceRig, this.v1);
    this.walker.x = h.x + 1.4;
    this.walker.z = h.z + 0.4;
    this.walker.y = this.terrain.heightAt(this.walker.x, this.walker.z);
    this.walker.vy = 0;
    this.walker.speed = 0;
    this.walker.yaw = Math.atan2(-(h.x - this.walker.x), -(h.z - this.walker.z));
    if (fresh) this.ox = 100;
    this.phase = "surface";
    this.camMode = "chase";
    this.astro.group.visible = true;
    this.screen = "play";
    this.useScene(this.surfaceScene, "surface");
    this.applyHull();
  }

  private buildMenu(): void {
    const scene = this.menuScene;
    scene.add(new THREE.HemisphereLight(0x9ec9ff, 0x1a120c, 0.45));
    const sun = new THREE.DirectionalLight(0xfff1dd, 2.6);
    sun.position.set(8, 4, 6);
    scene.add(sun);
    scene.add(buildStars(this.starCount(), 40, 90));
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 48, 32),
      new THREE.MeshStandardMaterial({ map: this.assets.earth, roughness: 0.72, metalness: 0.05 }),
    );
    earth.name = "menuEarth";
    scene.add(earth);
    const clouds = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 48, 32),
      new THREE.MeshStandardMaterial({ map: this.assets.clouds, transparent: true, depthWrite: false, roughness: 1 }),
    );
    clouds.name = "menuClouds";
    scene.add(clouds);
    scene.add(buildAtmosphere(2.15, new THREE.Color("#8ec8ff")));
    this.mountMenuShip();
  }

  private buildGarage(): void {
    const scene = this.garageScene;
    scene.background = new THREE.Color(0x07090d);
    scene.add(new THREE.HemisphereLight(0x88a0b8, 0x120c0a, 0.5));
    const key = new THREE.SpotLight(0xfff4e5, 8, 40, 0.5, 0.4, 1);
    key.position.set(6, 10, 8);
    scene.add(key);
    const fill = new THREE.PointLight(0x8ecfff, 3, 20);
    fill.position.set(-6, 3, 4);
    scene.add(fill);
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(8, 40),
      new THREE.MeshStandardMaterial({ color: 0x141a22, roughness: 0.4, metalness: 0.5 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    this.mountGarage();
  }

  private buildSolar(): void {
    const scene = this.solarScene;
    scene.add(buildStars(this.starCount(), 80, 160));
    scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const sunL = new THREE.PointLight(0xfff2d2, 4, 200);
    scene.add(sunL);
    // solar-sun-v1: flight scene wala hi Sun (texture + corona), chart mein chunne layak
    const sunObj = buildSun(2.4, this.assets.puff);
    scene.add(sunObj);
    this.solarSunGroup = sunObj;
    this.solarSun = sunObj.getObjectByName("sunCore") ?? null;
    const order: BodyId[] = ["earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune"];
    order.forEach((id, i) => {
      // solar-sun-v1: Earth pehle dist 0 pe tha, yani Sun ke andar chhupa hua. Ab Sun se bahar apni orbit mein.
      const dist = i === 0 ? 7 : 8 + i * 4.4;
      const ang = i * 0.85;
      const radius = id === "earth" ? 1.15 : id === "jupiter" ? 1.7 : id === "saturn" ? 1.45 : 0.7;
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 28, 18),
        new THREE.MeshStandardMaterial({ map: bodyTexture(this.assets, id), roughness: 0.7 }),
      );
      mesh.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
      mesh.userData.dest = id === "earth" ? "earth" : id;
      scene.add(mesh);
      this.solarMeshes.push(mesh);
      {
        const pts: THREE.Vector3[] = [];
        for (let k = 0; k <= 96; k++) {
          const a = (k / 96) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * dist, 0, Math.sin(a) * dist));
        }
        scene.add(
          new THREE.LineLoop(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({ color: 0x3c4d60 }),
          ),
        );
      }
      if (id === "earth") {
        const clouds = new THREE.Mesh(
          new THREE.SphereGeometry(radius * 1.03, 28, 18),
          new THREE.MeshStandardMaterial({ map: this.assets.clouds, transparent: true, depthWrite: false }),
        );
        clouds.position.copy(mesh.position);
        scene.add(clouds);
      }
      if (id === "saturn") {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(radius * 1.4, radius * 2.3, 48),
          new THREE.MeshBasicMaterial({ color: 0xd9c7a2, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
        );
        ring.rotation.x = Math.PI / 2.4;
        ring.position.copy(mesh.position);
        scene.add(ring);
      }
    });
    // minimap-v1: ship marker (orange cone + ring), position animSolar mein.
    {
      const g = new THREE.Group();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 12), new THREE.MeshBasicMaterial({ color: 0xe8893a }));
      cone.rotation.x = Math.PI; // nok neeche: "yahan"
      g.add(cone);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.06, 8, 28), new THREE.MeshBasicMaterial({ color: 0xe8893a }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.9;
      ring.name = "shipRing";
      g.add(ring);
      scene.add(g);
      this.solarShip = g;
    }
    // deep-galaxy-v1: every gate is a spiral galaxy beyond Neptune. The invisible sphere is the click target (userData.dest, like the
    // planets) and carries the tilt and the spin (the loop in animSolar turns every solarMeshes entry about its own y axis).
    for (const id of DEEP_IDS) {
      const g = CHART_GALAXY[id];
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(g.size, 8, 6),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.position.set(Math.cos(g.ang) * g.dist, 0, Math.sin(g.ang) * g.dist);
      hit.rotation.x = g.tilt;
      hit.userData.dest = id;
      hit.userData.ringScale = g.size * 1.3;
      hit.add(buildGalaxy(g.size, g.color));
      scene.add(hit);
      this.solarMeshes.push(hit);
    }
    scene.add(this.focusRing);
  }

  private buildPad(): void {
    const scene = this.padScene;
    scene.add(buildSpaceport(this.assets));
    scene.add(new THREE.HemisphereLight(0xf0d2b4, 0x2a241c, 0.55));
    const sun = new THREE.DirectionalLight(0xfff0dc, 2.5);
    sun.position.set(18, 22, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 70;
    sun.shadow.camera.left = -24;
    sun.shadow.camera.right = 24;
    sun.shadow.camera.top = 24;
    sun.shadow.camera.bottom = -24;
    scene.add(sun);
    const warm = new THREE.PointLight(0xe8893a, 4, 18);
    warm.position.set(2, 4, 3);
    scene.add(warm);
    scene.add(this.astro.group);
    this.mountPadShip();
  }

  private buildFlight(): void {
    const scene = this.flightScene;
    this.flightStars = buildStars(this.starCount(), 400, 1200);
    scene.add(this.flightStars);
    scene.add(new THREE.HemisphereLight(0xc5d7ee, 0x0c0e12, 0.22));
    const sun = new THREE.DirectionalLight(0xfff6ea, 2.3);
    sun.position.set(80, 30, 20);
    scene.add(sun);
    scene.add(new THREE.AmbientLight(0x223044, 0.35));
    const sunObj = buildSun(SUN_RADIUS, this.assets.puff);
    sunObj.position.copy(SUN_DIR).multiplyScalar(SUN_DIST);
    scene.add(sunObj);
    for (const id of BODY_IDS) {
      const def = BODIES[id];
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(def.radius, id === "earth" ? 64 : 40, id === "earth" ? 48 : 28),
        new THREE.MeshStandardMaterial({
          map: bodyTexture(this.assets, id),
          roughness: id === "earth" ? 0.68 : 0.86,
          metalness: 0.04,
          bumpMap: id === "moon" ? this.assets.moon : null,
          bumpScale: id === "moon" ? 0.18 : 0,
        }),
      );
      mesh.position.copy(this.bodyPos.get(id)!);
      scene.add(mesh);
      if (id === "earth") {
        const clouds = new THREE.Mesh(
          new THREE.SphereGeometry(def.radius * 1.02, 64, 48),
          new THREE.MeshStandardMaterial({
            map: this.assets.clouds,
            transparent: true,
            depthWrite: false,
            roughness: 1,
          }),
        );
        clouds.position.copy(mesh.position);
        clouds.name = "flightClouds";
        scene.add(clouds);
        scene.add(buildAtmosphere(def.radius, new THREE.Color("#8ecfff")));
        const atmo = scene.children[scene.children.length - 1]!;
        atmo.position.copy(mesh.position);
      } else if (def.atmo > 0 && !def.gas) {
        const at = buildAtmosphere(def.radius, new THREE.Color(def.color));
        at.position.copy(mesh.position);
        scene.add(at);
      } else if (def.gas) {
        const at = buildAtmosphere(def.radius, new THREE.Color(def.color));
        at.position.copy(mesh.position);
        scene.add(at);
      }
      if (id === "saturn") {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(def.radius * 1.35, def.radius * 2.15, 64),
          new THREE.MeshBasicMaterial({
            color: 0xe6d3a4,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.8,
          }),
        );
        ring.rotation.x = Math.PI / 2.3;
        ring.position.copy(mesh.position);
        scene.add(ring);
      }
    }
    const st = this.buildStation();
    st.position.copy(this.station);
    scene.add(st);
    this.stationGroup = st;
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x8ecfff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const [key, pos] of this.beacons) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.assets.puff, color: key === "station" ? 0xe8893a : 0x8ecfff, depthTest: false }),
      );
      sprite.position.copy(pos);
      sprite.userData.beacon = true;
      scene.add(sprite);
      if (key === "earth" || key === "moon" || key === "mars") {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 30, 6, 1, true), beamMat);
        const n = key === "earth" ? PAD : this.zoneNormal(key, new THREE.Vector3());
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().normalize());
        beam.position.copy(pos).addScaledVector(n, 15);
        beam.userData.beaconBeam = true;
        scene.add(beam);
      }
    }
    scene.add(this.heat);
    this.buildZoneRings(scene);
    this.ensureFlightRig();
  }

  private cacheBodies(): void {
    for (const id of BODY_IDS) {
      const [x, y, z] = bodyOffset(id);
      this.bodyPos.set(id, new THREE.Vector3(x, y, z));
    }
    // eva-v1: the station hangs on the Earth-Moon line, STATION_DIST su out, so you pass it on the way to the Moon.
    this.station.copy(this.bodyPos.get("moon")!).normalize().multiplyScalar(STATION_DIST);
    this.beacons.set("earth", PAD.clone().multiplyScalar(BODIES.earth.radius));
    this.beacons.set("station", this.station.clone());
    for (const id of DEEP_IDS) {
      const [x, y, z] = deepOffset(id);
      this.beacons.set(id, new THREE.Vector3(x, y, z));
    }
    for (const id of BODY_IDS) {
      if (id === "earth") continue;
      const def = BODIES[id];
      if (def.gas) {
        const radial = this.bodyPos.get(id)!.clone().normalize();
        const tang = new THREE.Vector3().crossVectors(radial, new THREE.Vector3(0, 1, 0));
        if (tang.lengthSq() < 1e-4) tang.crossVectors(radial, new THREE.Vector3(1, 0, 0));
        tang.normalize();
        this.beacons.set(id, this.bodyPos.get(id)!.clone().addScaledVector(tang, def.radius + 9));
      } else {
        const n = this.bodyPos.get(id)!.clone().normalize().multiplyScalar(-1);
        this.beacons.set(id, this.bodyPos.get(id)!.clone().addScaledVector(n, def.radius + 0.2));
      }
    }
    this.buildZoneNormals();
    // autopilot-v1: planets (aur Sun) jinke gird ghoom kar jana hai. "clear" = atmosphere ki boundary + thoda.
    const v3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
    this.apBodies = BODY_IDS.map((id) => ({ id, c: v3(this.bodyPos.get(id)!), r: BODIES[id].radius, clear: PLANETS[id].boundary + 6 }));
    this.apBodies.push({ id: "sun", c: v3(SUN_POS), r: SUN_RADIUS, clear: (SUN_WARN * 1.05 - SUN_RADIUS) / 0.8 });
  }

  /** Vesper Station, all primitives: a cylinder module along x, two solar panels along +-z, a mast with a dish, an alarm lamp. */
  private buildStation(): THREE.Group {
    const g = new THREE.Group();
    const m = this.assets.mats;
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 5, 14), m.white);
    body.rotation.z = Math.PI / 2;
    g.add(body);
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.96, 0.96, 0.25, 14), m.metal);
      cap.rotation.z = Math.PI / 2;
      cap.position.x = sx * 2.4;
      g.add(cap);
    }
    for (const sz of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.4, 6), m.metal);
      arm.rotation.x = Math.PI / 2;
      arm.position.z = sz * 1.5;
      g.add(arm);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.06, 3.0), m.solar);
      panel.position.z = sz * 3.2;
      g.add(panel);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.8, 6), m.metal);
    mast.position.set(-1.8, 1.8, 0);
    g.add(mast);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m.white);
    dish.rotation.x = Math.PI;
    dish.position.set(-1.8, 2.75, 0);
    g.add(dish);
    this.stationAlarmMat = new THREE.MeshBasicMaterial({ color: 0x4a0d0d });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), this.stationAlarmMat);
    lamp.position.set(2.4, 1.0, 0);
    g.add(lamp);
    this.stationAlarm = new THREE.PointLight(0xff2a1a, 0, 14);
    this.stationAlarm.position.copy(lamp.position);
    g.add(this.stationAlarm);
    return g;
  }

  private mountMenuShip(): void {
    if (this.menuRig) {
      this.menuScene.remove(this.menuRig.group);
      this.disposeObject(this.menuRig.group);
    }
    this.menuRig = buildShip(this.save.selected, this.assets, this.lookFor(this.save.selected));
    this.menuRig.group.scale.setScalar(0.35);
    this.menuScene.add(this.menuRig.group);
  }

  private mountGarage(): void {
    if (this.garageRig) {
      this.garageScene.remove(this.garageRig.group);
      this.disposeObject(this.garageRig.group);
    }
    this.garageRig = buildShip(this.inspect, this.assets, this.lookFor(this.inspect, true));
    this.seat(this.garageRig, 0, 0, 0);
    this.garageScene.add(this.garageRig.group);
  }

  private mountPadShip(): void {
    if (this.padRig) {
      this.padScene.remove(this.padRig.group);
      this.disposeObject(this.padRig.group);
    }
    this.padRig = buildShip(this.save.selected, this.assets, this.lookFor(this.save.selected));
    this.seat(this.padRig, 0, 0, 1.05, this.save.selected !== "lunar");
    this.padScene.add(this.padRig.group);
    this.baseY.set(this.padRig, this.padRig.group.position.y);
  }

  private ensureFlightRig(): ShipRig {
    if (!this.flightRig || this.flightRig.group.userData.kind !== this.rigKey(this.save.selected)) {
      if (this.flightRig) {
        this.flightScene.remove(this.flightRig.group);
        this.disposeObject(this.flightRig.group);
      }
      this.flightRig = buildShip(this.save.selected, this.assets, this.lookFor(this.save.selected));
      this.flightRig.group.userData.kind = this.rigKey(this.save.selected);
      this.flightRig.group.scale.setScalar(FLIGHT_SCALE);
      this.flightScene.add(this.flightRig.group);
    }
    return this.flightRig;
  }

  private seat(rig: ShipRig, x: number, z: number, ground: number, upright = false): void {
    // upright-launch-v1
    rig.group.scale.setScalar(1);
    rig.group.rotation.set(upright ? -Math.PI / 2 : 0, 0, 0);
    rig.group.position.set(x, 0, z);
    rig.group.updateMatrixWorld(true);
    const box = new THREE.Box3();
    if (upright) for (const h of rig.hull) box.expandByObject(h);
    else box.setFromObject(rig.group);
    rig.group.position.y += ground - box.min.y + 0.02;
    const size = new THREE.Vector3();
    box.getSize(size);
    rig.group.userData.hx = upright ? Math.max(size.x * 0.38, 1.1) : size.x * 0.38;
    rig.group.userData.hz = upright ? Math.max(size.z * 0.38, 1.1) : size.z * 0.38;
    rig.group.userData.upright = upright;
    rig.group.updateMatrixWorld(true);
  }

  private hatchWorld(rig: ShipRig, out: THREE.Vector3): THREE.Vector3 {
    rig.group.updateMatrixWorld(true);
    return out.copy(rig.hatch).applyMatrix4(rig.group.matrixWorld);
  }

  private animMenu(dt: number): void {
    const earth = this.menuScene.getObjectByName("menuEarth");
    const clouds = this.menuScene.getObjectByName("menuClouds");
    if (earth && !this.reduce) earth.rotation.y += dt * 0.05;
    if (clouds && !this.reduce) clouds.rotation.y += dt * 0.08;
    if (this.menuRig) {
      const a = this.menuT * 0.25;
      const px = Math.cos(a) * 4.4;
      const pz = Math.sin(a) * 4.4;
      this.menuRig.group.position.set(px, 0.85 + Math.sin(this.menuT * 0.6) * 0.15, pz);
      this.v1.set(-Math.sin(a), 0, Math.cos(a)).normalize();
      this.v2.set(0, 1, 0);
      this.v3.crossVectors(this.v2, this.v1).normalize();
      this.basis.makeBasis(this.v3, this.v2, this.v1);
      this.menuRig.group.quaternion.setFromRotationMatrix(this.basis);
    }
    const ang = this.menuT * (this.reduce ? 0 : 0.07);
    this.camera.position.set(Math.sin(ang) * 8.2, 1.8, Math.cos(ang) * 8.2);
    this.camera.lookAt(0, 0.6, 0);
  }

  private animGarage(dt: number, drag: { x: number; y: number }, wheel: number): void {
    this.garageDist = THREE.MathUtils.clamp(this.garageDist + wheel * 0.012, 7, 20);
    if (this.garageRig) {
      this.garageRig.group.rotation.y += drag.x * 0.012;
      if (!this.reduce && Math.abs(drag.x) < 0.2) this.garageRig.group.rotation.y += dt * 0.12;
    }
    this.camera.position.set(this.garageDist * 0.62, 2.2 + this.garageDist * 0.08, this.garageDist);
    this.camera.lookAt(0, 1.3, 0);
    // garage-split-v1: ship screen ke ek aadhe hisse ke beech mein (landscape: left half, portrait: upar wala half);
    // dusre half mein details panel hai.
    const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.garageDist;
    // side-panel-v1: landscape mein panel screen ka 38% (max 30rem) hai, ship bacha hua hissa ke beech mein (CSS .sb-garage-side jaisa formula)
    if (this.camera.aspect >= 1) {
      this.camera.translateX(viewH * this.camera.aspect * (this.sidePanelFrac() / 2));
    } else this.camera.translateY(-viewH * 0.25);
  }

  private animSolar(_dt: number, drag: { x: number; y: number }, wheel: number): void {
    this.solarYaw += drag.x * 0.005;
    this.solarPitch = THREE.MathUtils.clamp(this.solarPitch + drag.y * 0.003, -0.2, 1.05);
    this.solarDist = THREE.MathUtils.clamp(this.solarDist + wheel * 0.02, 16, CHART_ZOOM_MAX);
    const cp = Math.cos(this.solarPitch);
    this.camera.position.set(
      Math.sin(this.solarYaw) * this.solarDist * cp,
      Math.sin(this.solarPitch) * this.solarDist,
      Math.cos(this.solarYaw) * this.solarDist * cp,
    );
    this.camera.lookAt(0, 0, 0);
    // side-panel-v2: landscape mein orrery bache hue hisse (panel ke bahar) ke beech mein
    if (this.camera.aspect >= 1) {
      const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.solarDist;
      this.camera.translateX(viewH * this.camera.aspect * (this.sidePanelFrac() / 2));
    }
    const focus = this.chartSun ? this.solarSunGroup : this.solarMeshes.find((m) => m.userData.dest === this.chartFocus);
    // deep-galaxy-v1: a galaxy sits outside the planets, so the camera backs off to show the selected one; a planet brings the default view back.
    if (focus && !this.chartSun && this.chartFocus !== this.framedFocus) {
      this.framedFocus = this.chartFocus;
      const far = focus.position.length();
      if (far > 40) this.solarDist = Math.min(CHART_ZOOM_MAX, Math.max(this.solarDist, far * 1.7));
      else if (this.solarDist > 80) this.solarDist = 36;
    }
    if (this.solarShip) {
      this.chartShipPos(this.solarShip.position);
      this.solarShip.position.y += 1.9;
      const ring = this.solarShip.getObjectByName("shipRing");
      if (ring && !this.reduce) ring.scale.setScalar(1 + 0.25 * Math.sin(performance.now() * 0.005));
    }
    if (focus) {
      this.focusRing.position.copy(focus.position);
      this.focusRing.scale.setScalar(this.chartSun ? 3 : ((focus.userData.ringScale as number | undefined) ?? 1));
      this.focusRing.lookAt(this.camera.position);
    }
    if (!this.reduce) {
      for (const m of this.solarMeshes) m.rotation.y += 0.002;
      const sg = this.solarSunGroup;
      if (sg) {
        const t = performance.now() * 0.001;
        const corona = sg.userData.corona as { sprite: THREE.Sprite; base: number }[];
        corona.forEach((c, i) => c.sprite.scale.setScalar(c.base * (1 + 0.035 * Math.sin(t * (0.8 + i * 0.5) + i))));
      }
    }
  }

  /** minimap-v1: ship ki asli jagah. Pad / surface par us planet ka centre + thoda upar. */
  private shipWorld(out: THREE.Vector3): THREE.Vector3 {
    if (this.phase === "flight" || this.phase === "eva" || this.phase === "liftoff") return out.copy(this.flightPos);
    if (this.phase.startsWith("surface")) return out.copy(this.bodyPos.get(this.surfaceBody)!);
    return out.copy(PAD).multiplyScalar(BODIES.earth.radius);
  }

  /** The two places (planets / gates) nearest to the ship, nearest first, with distances. */
  private nearestTwo(p: THREE.Vector3): { a: DestId; da: number; b: DestId; db: number } {
    const list: { id: DestId; d: number }[] = [];
    for (const id of BODY_IDS) list.push({ id, d: p.distanceTo(this.bodyPos.get(id)!) - BODIES[id].radius });
    for (const id of DEEP_IDS) list.push({ id, d: p.distanceTo(this.beacons.get(id)!) });
    list.sort((x, y) => x.d - y.d);
    return { a: list[0]!.id, da: Math.max(0, list[0]!.d), b: list[1]!.id, db: Math.max(0, list[1]!.d) };
  }

  /** minimap-v1: orrery (not to scale) par ship: do qareeb tareen jagahon ke beech, faasle ke hisaab se. */
  private chartShipPos(out: THREE.Vector3): THREE.Vector3 {
    const p = this.shipWorld(this.v5);
    const chartOf = (id: DestId) => this.solarMeshes.find((m) => m.userData.dest === id)?.position;
    if (this.phase.startsWith("surface")) return out.copy(chartOf(this.surfaceBody) ?? out.set(0, 0, 0));
    const n = this.nearestTwo(p);
    const a = chartOf(n.a);
    const b = chartOf(n.b);
    if (!a) return out.set(0, 0, 0);
    if (!b) return out.copy(a);
    const t = n.da / Math.max(1e-6, n.da + n.db);
    return out.copy(a).lerp(b, Math.min(0.5, t));
  }

  /** minimap-v1: "Near Mars" jaisi line Solar chart ke panel ke liye. */
  private shipWhere(): string {
    if (this.phase.startsWith("surface")) return `On ${BODIES[this.surfaceBody].name}`;
    if (this.phase !== "flight" && this.phase !== "eva" && this.phase !== "liftoff") return "At Northline, Earth";
    const n = this.nearestTwo(this.flightPos);
    const name = DESTS[n.a].name;
    if (n.da < 60) return `Near ${name} · ${km(n.da)} away`;
    return `Between ${name} and ${DESTS[n.b].name}`;
  }

  /** minimap-v1: corner map ka data (top-down, x / z). Har frame UI isko bulata hai, is liye ek hi object dobara use hota hai. */
  private mm: MiniMapData = {
    sx: 0,
    sz: 0,
    hx: 0,
    hz: -1,
    tx: 0,
    tz: 0,
    tdist: 0,
    bodies: [] as { id: string; x: number; z: number; r: number; color: string }[],
    station: { x: 0, z: 0 },
    sun: { x: 0, z: 0, r: 0 },
  };
  miniMap(): MiniMapData | null {
    if (this.screen !== "play" || (this.phase !== "flight" && this.phase !== "eva")) return null;
    const m = this.mm;
    if (!m.bodies.length) {
      for (const id of BODY_IDS) {
        const c = this.bodyPos.get(id)!;
        m.bodies.push({ id, x: c.x, z: c.z, r: BODIES[id].radius, color: BODIES[id].color });
      }
      m.station = { x: this.station.x, z: this.station.z };
      m.sun = { x: SUN_POS.x, z: SUN_POS.z, r: SUN_RADIUS };
    }
    const p = this.phase === "eva" ? this.evaPos : this.flightPos;
    m.sx = p.x;
    m.sz = p.z;
    const rig = this.flightRig;
    if (rig) {
      const f = this.forward(rig, this.v5);
      m.hx = f.x;
      m.hz = f.z;
    }
    const t = this.targetPoint(this.v5);
    m.tx = t.x;
    m.tz = t.z;
    m.tdist = p.distanceTo(t);
    return m;
  }

  private pickSolar(click: { x: number; y: number }): void {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.x = (click.x / rect.width) * 2 - 1;
    this.ndc.y = -(click.y / rect.height) * 2 + 1;
    this.ray.setFromCamera(this.ndc, this.camera);
    const hits = this.ray.intersectObjects(this.solarSun ? [...this.solarMeshes, this.solarSun] : this.solarMeshes, false);
    const hit = hits[0];
    if (hit && hit.object === this.solarSun) {
      this.focusSun();
      return;
    }
    const dest = hit?.object.userData.dest as DestId | undefined;
    if (dest && dest in DESTS) {
      this.chartFocus = dest;
      this.chartSun = false;
      this.audio.ui();
      this.notifyNow = true;
    }
  }

  private tickSpin(dt: number): void {
    const spin = (rig: ShipRig | null) => {
      rig?.group.traverse((o) => {
        if (o.userData.spin) o.rotation.z += dt * 0.4;
      });
    };
    spin(this.flightRig);
    spin(this.garageRig);
    spin(this.menuRig);
    spin(this.padRig);
    const clouds = this.flightScene.getObjectByName("flightClouds");
    if (clouds && !this.reduce) clouds.rotation.y += dt * 0.01;
    const sunObj = this.flightScene.getObjectByName("sun");
    if (sunObj && !this.reduce) {
      const t = performance.now() * 0.001;
      const corona = sunObj.userData.corona as { sprite: THREE.Sprite; base: number }[];
      corona.forEach((c, i) => c.sprite.scale.setScalar(c.base * (1 + 0.035 * Math.sin(t * (0.8 + i * 0.5) + i))));
      const core = sunObj.getObjectByName("sunCore");
      if (core) core.rotation.y += dt * 0.01;
    }
    this.updatePuffs(dt);
    this.vfx.update(dt);
    this.updateBeaconScales();
  }

  private updateBeaconScales(): void {
    if (this.view !== "flight") return;
    this.flightScene.traverse((o) => {
      if (!o.userData.beacon) return;
      const d = this.camera.position.distanceTo(o.position);
      const s = THREE.MathUtils.clamp(d * 0.03, 1.2, 18);
      o.scale.setScalar(s);
    });
  }

  private paintInstruments(): void {
    const alt = this.phase === "flight" ? km(this.altitude()) : "PAD";
    const spd = this.phase === "flight" ? mps(this.velLen()) : "0 m/s";
    const fuel = `${Math.round((this.fuel / Math.max(1, this.stats().fuel)) * 100)}% FUEL`;
    this.assets.paintScreen([alt, spd, fuel, DESTS[this.save.destination].name]);
  }

  private initPuffs(): void {
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.assets.puff,
        color: 0xd5d8df,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const mesh = new THREE.Sprite(mat);
      mesh.visible = false;
      this.puffGroup.add(mesh);
      this.puffs.push({ mesh, life: 0, max: 1, v: new THREE.Vector3() });
    }
  }

  private attachPuffs(scene: THREE.Scene): void {
    this.puffGroup.removeFromParent();
    scene.add(this.puffGroup);
    if (this.vfx) {
      this.vfx.clear(); // vfx-polish-v1: scene badli to purane particles ki positions galat hongi
      this.vfx.group.removeFromParent();
      scene.add(this.vfx.group);
    }
  }

  private emitPuff(origin: THREE.Vector3, upward: number): void {
    const p = this.puffs.find((item) => item.life <= 0);
    if (!p) return;
    p.life = p.max = 0.8 + Math.random() * 0.7;
    p.mesh.visible = true;
    p.mesh.position.copy(origin);
    p.mesh.position.x += (Math.random() - 0.5) * 1.4;
    p.mesh.position.z += (Math.random() - 0.5) * 1.4;
    p.v.set((Math.random() - 0.5) * 2.2, upward * (0.4 + Math.random()), (Math.random() - 0.5) * 2.2);
    p.mesh.scale.setScalar(1);
  }

  private updatePuffs(dt: number): void {
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.v.y += dt * 0.8;
      const k = Math.max(0, p.life / p.max);
      p.mesh.scale.setScalar(1.4 + (1 - k) * 7);
      (p.mesh.material as THREE.SpriteMaterial).opacity = k * 0.35;
      if (p.life <= 0) p.mesh.visible = false;
    }
  }

  // ---- contracts-v1 ----------------------------------------------------------------

  private tickContracts(dt: number): void {
    if (!this.contracts.activeId) return;
    const p = this.probe;
    p.phase = this.phase;
    p.flying = this.phase === "flight";
    p.onFoot = this.phase === "surface";
    p.onEva = this.phase === "eva";
    p.drainMult = this.phase === "eva" ? this.evaDrain : 1;
    p.speed = p.flying ? this.velLen() : 0;
    this.contracts.tick(dt, p);
  }

  private contractsSnap(): ContractsSnap {
    return {
      active: this.contracts.activeView(),
      result: this.contracts.result,
      board: this.screen === "missions" ? this.contracts.boardView().map((c) => ({ ...c, bestStars: this.save.best[c.planet]?.stars ?? 0 })) : [],
      // missions-guide-v1: har planet ka poora contract list (board se alag), sirf Missions screen mein
      all: this.screen === "missions" ? this.contracts.allView().map((c) => ({ ...c, bestStars: this.save.best[c.planet]?.stars ?? 0 })) : [],
      acceptBlock: null,
      xp: this.contracts.data.xp,
    };
  }

  /** The contract spot the walker is standing on (pad crate / surface drop marker), if any. */
  private contractSpotNear(): SpotView | null {
    const scene = this.phase === "pad" ? "pad" : this.phase === "surface" ? "surface" : null;
    if (!scene || !this.contracts.activeId) return null;
    for (const sp of this.contracts.spots(scene, scene === "surface" ? this.surfaceBody : null)) {
      if (this.walkerDistXYZ(sp.x, sp.z) < 2.1) return sp;
    }
    return null;
  }

  /** Keeps the 3D markers (crate, drop beacon) in step with the active contract. Cheap: rebuilds only when the key changes. */
  private syncContractMarkers(dt: number): void {
    let key = "";
    let spots: SpotView[] = [];
    const scene = this.phase === "pad" ? "pad" : this.phase === "surface" ? "surface" : this.phase === "eva" ? "eva" : null;
    if (scene && this.screen !== "menu") {
      spots = this.contracts.spots(scene, scene === "surface" ? this.surfaceBody : null);
      if (spots.length) key = `${this.activeScene.uuid}|${this.contracts.rev}`;
    }
    if (key !== this.markerKey) {
      this.markerKey = key;
      this.clearMarkers();
      if (key) this.buildMarkers(spots);
      // briefing intel: the zone a landAtZone objective wants is marked on the scanner without a ping
      for (const zid of this.contracts.hintZones()) {
        if (!this.save.zonesFound.includes(zid)) this.save.zonesFound.push(zid);
      }
    }
    if (this.markerGroup) {
      const t = performance.now() * 0.001;
      for (const c of this.markerGroup.children) {
        c.rotation.y += dt * 0.9;
        const bob = c.userData.bob as number | undefined;
        if (bob !== undefined) c.position.y = bob + Math.sin(t * 2.2) * 0.08;
      }
    }
  }

  private clearMarkers(): void {
    if (!this.markerGroup) return;
    this.markerGroup.parent?.remove(this.markerGroup);
    this.disposeObject(this.markerGroup);
    this.markerGroup = null;
  }

  private buildMarkers(spots: SpotView[]): void {
    const g = new THREE.Group();
    g.name = "contractMarkers";
    for (const sp of spots) {
      const pickup = sp.kind === "pickup";
      const crew = sp.icon === "crew";
      if (sp.icon === "repair") {
        // eva-v1: small glowing repair marker, positioned relative to the station (zero-g, so it has a height too)
        const rm = new THREE.Group();
        rm.position.set(this.station.x + sp.x, this.station.y + (sp.y ?? 0), this.station.z + sp.z);
        rm.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb347 })));
        const halo = new THREE.Mesh(
          new THREE.TorusGeometry(0.4, 0.025, 6, 24),
          new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.85 }),
        );
        halo.rotation.x = Math.PI / 2;
        rm.add(halo);
        g.add(rm);
        continue;
      }
      const color = crew ? 0x7dd3fc : pickup ? 0xffb347 : 0x5eead4;
      const y = this.phase === "surface" && this.terrain ? this.terrain.heightAt(sp.x, sp.z) : this.phase === "pad" ? 0.02 : 0;
      const m = new THREE.Group();
      m.position.set(sp.x, y, sp.z);
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.1, 7, 8, 1, true),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      beam.position.y = 3.5;
      m.add(beam);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.1, 0.05, 6, 28),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }),
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.06;
      m.add(ring);
      if (crew) {
        const suit = new THREE.MeshStandardMaterial({ color: 0xe8eef5, emissive: 0x7dd3fc, emissiveIntensity: 0.35, roughness: 0.6 });
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.9, 8), suit);
        torso.position.y = 0.75;
        const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), suit);
        helmet.position.y = 1.45;
        const visor = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb347 }));
        visor.position.set(0, 1.47, 0.12);
        m.add(torso, helmet, visor);
      } else if (pickup) {
        const crate = new THREE.Mesh(
          new THREE.BoxGeometry(0.7, 0.7, 0.7),
          new THREE.MeshStandardMaterial({ color: 0xd9822b, emissive: 0xffb347, emissiveIntensity: 0.55, roughness: 0.5 }),
        );
        crate.position.y = 0.55;
        crate.userData.bob = 0.55;
        m.add(crate);
      }
      g.add(m);
    }
    this.activeScene.add(g);
    this.markerGroup = g;
  }

  private onContractFinish(r: ContractResult): void {
    if (r.kind === "success" && r.reward) {
      this.save.credits += r.reward.credits;
      haptic.success();
      this.audio.beep(660, 0.12, "triangle", 0.06);
      this.audio.beep(990, 0.18, "triangle", 0.05);
    } else {
      haptic.heavy();
      this.audio.alarm();
    }
    this.throttle = 0;
    this.audio.setThrottle(0);
    this.persist(true);
    this.notifyNow = true;
  }

  // ---- contracts API (called from the UI) ----

  acceptContract(id: string): void {
    // missions-guide-v1: planet screen se koi bhi unlocked contract le sakte hain (board ka rule yahan nahi)
    const err = this.contracts.accept(id, { any: true });
    if (err) {
      this.toast(err);
      return;
    }
    this.audio.ui();
    this.toast("Contract accepted.");
    this.persist(true);
  }

  /** Board button: draw a fresh set of contracts (not while one is active). */
  refreshContracts(): void {
    if (this.contracts.activeId) {
      this.toast("Finish or abandon your contract first.");
      return;
    }
    this.contracts.refreshBoard();
    this.audio.ui();
    this.persist(true);
  }

  abandonContract(): void {
    const title = this.contracts.abandon();
    if (!title) return;
    this.toast(`Abandoned: ${title}`);
    this.persist(true);
  }

  /** admob-v1: rewarded ad ka bonus = mission reward ka 50%. Har result par sirf ek baar. */
  private adBonusView(): { amount: number; claimed: boolean } | null {
    const r = this.contracts.result;
    if (!r || r.kind !== "success" || !r.reward) return null;
    return { amount: Math.max(1, Math.round(r.reward.credits * 0.5)), claimed: this.adBonusFor === r };
  }

  /** Rewarded ad poora dekhne ke baad UI isko bulata hai. */
  claimAdBonus(): void {
    const r = this.contracts.result;
    const b = this.adBonusView();
    if (!r || !b || b.claimed) return;
    this.adBonusFor = r;
    this.save.credits += b.amount;
    haptic.success();
    this.toast(`Ad bonus +${b.amount} CR`);
    this.persist(true);
    this.notifyNow = true;
  }

  /** Result screen: "Back" (menu) or "Next" (missions board) after success, "Retry" after a failure. */
  contractResultAction(kind: "retry" | "next" | "back"): void {
    const r = this.contracts.result;
    if (!r) return;
    onMissionEnd(); // admob-v1
    this.contracts.dismissResult();
    if (kind === "retry") {
      const err = this.contracts.accept(r.id, { retry: true });
      if (err) {
        this.toast(err);
        this.persist(true);
        return;
      }
      // Every contract starts on the pad (cargo is loaded there), so a retry takes you back to Northline.
      if (this.phase !== "pad") {
        this.fuel = Math.max(this.fuel, this.stats().fuel * 0.3);
        this.life = this.stats().life;
        this.cleanupEva();
        this.resetFlightControls();
        this.enterPad();
      }
      this.toast("Contract restarted. Load up at Northline.");
      this.persist(true);
      this.notifyNow = true;
      return;
    }
    this.persist(true);
    if (kind === "next") this.open("missions");
    else this.open("menu");
  }

  private prompt(): string | null {
    if (this.screen !== "play" || this.modalQ.length) return null;
    if (this.phase === "countdown" || this.phase === "surfaceCountdown") return "E  Abort countdown";
    if (this.phase === "cockpit" || this.phase === "surfaceCockpit") return "E  Exit hatch";
    if (this.phase === "flight") return this.canStartEva() ? "E  Start EVA" : null;
    if (this.phase === "eva") {
      const sp = this.evaSpotNear();
      if (sp) return `Hold E  ${sp.label}`;
      return this.evaPos.distanceTo(this.flightPos) < EVA_AIRLOCK ? "E  Enter airlock" : null;
    }
    const spot = this.contractSpotNear();
    if (spot) return `E  ${spot.label}`;
    if (this.phase === "pad" && this.padRig) {
      if (this.walkerDist(this.hatchWorld(this.padRig, this.v1)) < 2.6) return "E  Board spacecraft";
      if (this.walkerDistXYZ(7.5, -5) < 2.8) return "E  Refuel";
    }
    if (this.phase === "surface" && this.surfaceRig && this.terrain) {
      for (const s of this.terrain.samples) {
        if (s.visible && this.walkerDist(s.position) < 2.1) return "E  Collect sample";
      }
      if (this.walkerDist(this.hatchWorld(this.surfaceRig, this.v1)) < 2.6) return "E  Enter spacecraft";
    }
    return null;
  }

  private detail(mission: MissionDef | null): string {
    if (!mission) return "Every beacon in the catalog has been logged.";
    if (mission.id === "reach-orbit") return `Hold the band  ${this.orbitHold.toFixed(1)} / 6 s`;
    if (mission.id === "moon-samples") return `Samples ${this.save.samples.moon ?? 0} / 3`;
    if (mission.id === "mars-samples") return `Samples ${this.save.samples.mars ?? 0} / 3`;
    if (this.phase === "flight") return `${mission.brief}  ·  ${km(this.flightPos.distanceTo(this.targetPoint(this.v5)))} out`;
    return mission.brief;
  }

  private walkerDist(p: THREE.Vector3): number {
    return Math.hypot(this.walker.x - p.x, this.walker.z - p.z);
  }

  private walkerDistXYZ(x: number, z: number): number {
    return Math.hypot(this.walker.x - x, this.walker.z - z);
  }

  private shipDistance(): number {
    const rig = this.surfaceRig;
    if (!rig || !this.phase.startsWith("surface")) return 0;
    return Math.hypot(this.walker.x - rig.group.position.x, this.walker.z - rig.group.position.z);
  }

  private syncRuntimeFromShip(full: boolean): void {
    const stats = this.stats();
    if (full) {
      this.fuel = stats.fuel;
      this.life = stats.life;
      this.save.fuel[this.save.selected] = this.fuel;
    } else {
      this.fuel = Math.min(stats.fuel, this.save.fuel[this.save.selected] ?? stats.fuel);
      this.life = stats.life;
    }
  }

  private parkFuel(): void {
    this.save.fuel[this.save.selected] = this.fuel;
  }

  private captureResume(): void {
    if (!this.save.started) {
      this.save.resume = null;
      return;
    }
    this.parkFuel();
    const rig = this.flightRig;
    this.save.resume = {
      view: this.phase === "flight" || this.phase === "eva" ? "flight" : this.phase.startsWith("surface") ? "surface" : "pad",
      body: this.phase.startsWith("surface") ? this.surfaceBody : "earth",
      dest: this.save.destination,
      fuel: this.fuel,
      life: this.life,
      ox: this.ox,
      pos: [this.flightPos.x, this.flightPos.y, this.flightPos.z],
      vel: [this.flightV.x, this.flightV.y, this.flightV.z],
      quat: rig ? [rig.group.quaternion.x, rig.group.quaternion.y, rig.group.quaternion.z, rig.group.quaternion.w] : [0, 0, 0, 1],
      yaw: this.walker.yaw,
      wx: this.walker.x,
      wz: this.walker.z,
      zi: this.landedZone,
    };
  }

  private persist(force: boolean): void {
    if (!force && !this.save.started) return;
    writeSave(this.save);
  }

  private toast(text: string): void {
    this.toastText = text;
    this.toastT = 3.4;
    this.notifyNow = true;
  }

  private useScene(scene: THREE.Scene, view: Spacebound["view"]): void {
    this.activeScene = scene;
    this.view = view;
    if (view === "flight") {
      this.camera.near = 0.05;
      this.camera.far = 9000;
    } else if (view === "solar") {
      this.camera.near = 0.1;
      this.camera.far = 400;
    } else {
      this.camera.near = 0.08;
      this.camera.far = 280;
    }
    this.camera.updateProjectionMatrix();
  }

  private starCount(): number {
    if (this.save.settings.quality === "low") return 800;
    if (this.save.settings.quality === "high") return 2200;
    return 1400;
  }

  private applyQuality(): void {
    const q: Quality = this.save.settings.quality;
    const dpr = q === "high" ? Math.min(window.devicePixelRatio || 1, 1.75) : q === "medium" ? Math.min(window.devicePixelRatio || 1, 1.35) : 1;
    this.renderer.setPixelRatio(dpr);
    this.vfx?.setQuality(q); // vfx-polish-v1
    this.renderer.shadowMap.enabled = q !== "low";
    this.resize();
  }

  private resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private disposeScene(scene: THREE.Scene): void {
    const keep = new Set<THREE.Material>(Object.values(this.assets.mats));
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const m of list) if (!keep.has(m)) m.dispose();
    });
  }

  private disposeObject(root: THREE.Object3D): void {
    const keep = new Set<THREE.Material>(Object.values(this.assets.mats));
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
      const list = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const m of list) if (!keep.has(m)) m.dispose();
    });
  }
}

