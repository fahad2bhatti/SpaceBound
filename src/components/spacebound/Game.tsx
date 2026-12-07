import { useEffect, useRef, useState } from "react";
import { initAds, setAdsRemoved, setBanner } from "@/game/ads"; // admob-v1
import { Welcome } from "./Welcome"; // welcome-gate-v1
import {
  Award,
  Camera,
  Eye,
  ShoppingBag,
  Compass,
  Gauge,
  Gem,
  Info,
  Map as MapIcon,
  Navigation,
  Pause as PauseIcon,
  Play,
  Rocket,
  RotateCcw,
  Settings,
  Timer,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  DESTS,
  DEST_LIST,
  MISSIONS,
  SHIP_LIST,
  SHIPS,
  activeMission,
  formatClock,
  formatInt,
  gateShip,
  isShipUnlocked,
  km,
  missionState,
  mps,
  shipStats,
  upgradeCost,
  type DestId,
  type ShipId,
  type Upgrade,
} from "@/game/catalog";
import { Spacebound, type Snap } from "@/game/engine";
import { MiniMap } from "./MiniMap"; // minimap-v1
import { haptic } from "@/game/haptics";
import { pickHint } from "@/game/hints";
import { placeWaypoint } from "@/game/waypoint";
import { ContractHud, ContractResultView } from "./Contracts";
import { MissionsScreen } from "./MissionsScreen";
import { Store, storeStartTab } from "./Store"; // store-v1
import { novaPrice } from "@/game/store"; // store-v1
import { PAINTS, STICKERS } from "@/game/cosmetics"; // looks-v1
import { SUN_GUIDE } from "@/game/guide";
import { LandingPanel } from "./Landing";
import { Cinema } from "./Cinema"; // cinema-v1
// phone-fix-map-v1
import { App as CapApp } from "@capacitor/app";
// phone-fix-menu-v1

function Cmd({
  children,
  onClick,
  tone = "ghost",
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: "ghost" | "accent";
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        tone === "accent"
          ? "flex min-h-11 w-full items-center justify-between gap-3 border border-accent bg-accent px-4 py-2 text-left font-display text-xl uppercase tracking-wide text-bg"
          : "flex min-h-11 w-full items-center justify-between gap-3 border border-line bg-surface px-4 py-2 text-left font-display text-xl uppercase tracking-wide text-fg hover:border-primary"
      }
    >
      {children}
    </button>
  );
}

// menu-compact-v1
// screens-compact-v1
function Panel({ children, compact, cls }: { children: React.ReactNode; compact?: boolean; cls?: string }) {
  return (
    <aside
      className={"pointer-events-auto flex max-h-full w-full flex-col gap-4 overflow-y-auto bg-bg/90 p-5 backdrop-blur-md sm:max-w-md sm:border-r sm:border-line sm:p-8" + (compact ? " sb-panel-menu" : " sb-panel" + (cls ? " " + cls : ""))}
    >
      {children}
    </aside>
  );
}

function Mark() {
  return (
    <div>
      <p className="font-display text-sm tracking-widest text-primary">NORTHLINE RANGE</p>
      <h1 className="font-display text-5xl uppercase leading-none text-fg sm:text-6xl">Spacebound</h1>
      <p className="font-display text-lg tracking-widest text-accent">Beyond Earth</p>
    </div>
  );
}

export function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Spacebound | null>(null);
  const [rev, setRev] = useState(0);
  const [live, setLive] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const [touchUi, setTouchUi] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const coarse = window.matchMedia("(pointer: coarse), (max-width: 800px)");
    const sync = () => setTouchUi(coarse.matches);
    sync();
    coarse.addEventListener("change", sync);
    try {
      const engine = new Spacebound(canvas, () => setRev((n) => n + 1));
      engineRef.current = engine;
      setLive(true);
    } catch (err) {
      setFault(err instanceof Error ? err.message : "The simulator failed to start.");
    }
    return () => {
      coarse.removeEventListener("change", sync);
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    let handle: { remove: () => void } | undefined;
    let cancelled = false;
    CapApp.addListener("backButton", () => {
      const e = engineRef.current;
      if (!e) return;
      const s = e.getSnap();
      if (s.screen === "menu" && !s.modal && !s.confirmNew) {
        CapApp.exitApp().catch(() => {});
      } else {
        e.escape();
      }
    })
      .then((h) => {
        if (cancelled) h.remove();
        else handle = h;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      handle?.remove();
    };
  }, []);

  const engine = engineRef.current;
  const snap = live && engine ? engine.getSnap() : null;
  void rev;

  const act = (fn: (e: Spacebound) => void) => {
    const e = engineRef.current;
    if (!e) return;
    e.audio.unlock();
    fn(e);
  };

  // admob-v1: age group + terms ke baad ads init; banner sirf main menu par.
  const adAge = snap?.ageGroup ?? null;
  const adGate = snap ? snap.gate : true;
  const adMenu = !!snap && snap.screen === "menu" && !snap.gate && !snap.store.adsRemoved;
  const adsOff = !!snap && snap.store.adsRemoved;
  useEffect(() => {
    setAdsRemoved(adsOff); // store-v1: Remove Ads khareeda to banner + interstitial band
  }, [adsOff]);
  useEffect(() => {
    if (!adGate && adAge) void initAds(adAge);
  }, [adGate, adAge]);
  useEffect(() => {
    void setBanner(adMenu);
  }, [adMenu]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-bg text-fg">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full touch-none" />
      <div className="pointer-events-none absolute inset-0">
        {!live && !fault && (
          <div className="flex h-full flex-col justify-end p-6 sm:max-w-md sm:p-10">
            <Mark />
            <p className="mt-4 text-sm text-muted">Bringing the pad online…</p>
          </div>
        )}
        {fault && (
          <div className="pointer-events-auto flex h-full items-center p-6">
            <p className="max-w-md text-fg">{fault}</p>
          </div>
        )}
        {snap?.fault && (
          <div className="pointer-events-auto p-6">
            <p className="max-w-md border border-line bg-surface p-4 text-sm">{snap.fault}</p>
          </div>
        )}
        {snap && snap.gate && <Welcome snap={snap} act={act} />}
        {snap && snap.screen === "menu" && !snap.gate && <Menu snap={snap} act={act} />}
        {snap && snap.screen === "garage" && <Garage snap={snap} act={act} />}
        {snap && snap.screen === "missions" && <MissionsScreen snap={snap} act={act} />}
        {snap && snap.screen === "solar" && <Solar snap={snap} act={act} />}
        {snap && snap.screen === "settings" && <SettingsPanel snap={snap} act={act} />}
        {snap && snap.screen === "credits" && <Credits act={act} />}
        {snap && snap.screen === "store" && <Store snap={snap} act={act} />}
        {snap && snap.screen === "pause" && <Pause snap={snap} act={act} />}
        {snap && snap.screen === "play" && !snap.cinema && (
          <Hud snap={snap} act={act} engineRef={engineRef} />
        )}
        {snap && snap.screen === "play" && !snap.cinema && !snap.modal && !snap.contracts.result && <Tips snap={snap} act={act} touch={touchUi} />}
        {snap && snap.screen === "play" && !snap.cinema && <ContractResultView snap={snap} act={act} />}
        {snap && snap.screen === "play" && !snap.cinema && snap.landing && !snap.modal && !snap.contracts.result && (
          <LandingPanel key={snap.landing.id} snap={snap} act={act} />
        )}
        {snap?.toast && !snap.cinema && (
          <p className="absolute left-1/2 top-[4.5rem] max-w-md -translate-x-1/2 border border-line bg-bg/90 px-4 py-2 text-center text-sm text-fg sb-toast">
            {snap.toast}
          </p>
        )}
        {snap && snap.modal && !snap.cinema && (
          <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-bg/70 p-4">
            <div className="w-full max-w-md border border-line bg-surface p-6 sb-modal">
              <p className="font-display tracking-widest text-accent">{snap.modal.kicker ?? "MISSION COMPLETE"}</p>
              <h2 className="mt-2 font-display text-4xl uppercase">{snap.modal.title}</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted">{snap.modal.text}</p>
              <p className="mt-4 font-display text-2xl text-primary">+{formatInt(snap.modal.reward)} CR</p>
              <div className="mt-5">
                <Cmd tone="accent" onClick={() => act((e) => e.ackModal())}>
                  Continue <CheckMark />
                </Cmd>
              </div>
            </div>
          </div>
        )}
        {snap && snap.flash > 0.04 && !snap.cinema && (
          <div className="absolute inset-0 bg-fg" style={{ opacity: Math.min(0.65, snap.flash) }} />
        )}
        {snap && touchUi && snap.screen === "play" && !snap.modal && !snap.cinema && <Touch snap={snap} act={act} />}
        {snap && touchUi && snap.screen === "play" && !snap.modal && !snap.cinema && (
          <div className="absolute left-1/2 top-3 flex -translate-x-1/2 gap-3 sb-topbtns">
            <button
              type="button"
              aria-label="Pause menu"
              className="pointer-events-auto flex min-h-14 min-w-14 touch-none select-none items-center justify-center rounded-xl border border-line bg-bg/80 px-4 active:bg-primary/30"
              onClick={() =>
                act((e) => {
                  haptic.tap();
                  e.escape();
                })
              }
            >
              <PauseIcon className="size-6" />
            </button>
            <button
              type="button"
              aria-label="Map"
              className="pointer-events-auto flex min-h-14 min-w-14 touch-none select-none items-center justify-center rounded-xl border border-line bg-bg/80 px-4 active:bg-primary/30"
              onClick={() =>
                act((e) => {
                  haptic.tap();
                  e.pause();
                  e.open("solar");
                })
              }
            >
              <MapIcon className="size-6" />
            </button>
            {snap.phase === "flight" && (
              // autopilot-v1
              <button
                type="button"
                aria-label="Autopilot"
                aria-pressed={!!snap.autopilot}
                className={
                  snap.autopilot
                    ? "pointer-events-auto flex min-h-14 min-w-14 touch-none select-none items-center justify-center rounded-xl border border-accent bg-accent/30 px-3 font-display text-sm tracking-wide text-accent"
                    : "pointer-events-auto flex min-h-14 min-w-14 touch-none select-none items-center justify-center rounded-xl border border-line bg-bg/80 px-3 font-display text-sm tracking-wide"
                }
                onClick={() =>
                  act((e) => {
                    haptic.tap();
                    e.toggleAutopilot();
                  })
                }
              >
                AUTO
              </button>
            )}
            {snap.phase === "flight" && (
              <button
                type="button"
                aria-label="Landing assist"
                aria-pressed={snap.settings.assist}
                className={
                  snap.settings.assist
                    ? "pointer-events-auto flex min-h-14 min-w-14 touch-none select-none items-center justify-center rounded-xl border border-primary bg-primary/30 px-3 font-display text-sm tracking-wide text-primary"
                    : "pointer-events-auto flex min-h-14 min-w-14 touch-none select-none items-center justify-center rounded-xl border border-line bg-bg/80 px-3 font-display text-sm tracking-wide"
                }
                onClick={() =>
                  act((e) => {
                    haptic.tap();
                    e.setSettings({ assist: !snap.settings.assist });
                  })
                }
              >
                ASSIST
              </button>
            )}
            {snap.phase === "flight" && snap.zones && (
              <button
                type="button"
                aria-label="Scan for landing zones"
                className="pointer-events-auto flex min-h-14 min-w-14 touch-none select-none items-center justify-center rounded-xl border border-accent bg-bg/80 px-3 font-display text-sm tracking-wide text-accent active:bg-accent/30"
                onClick={() =>
                  act((e) => {
                    haptic.tap();
                    e.scanNow();
                  })
                }
              >
                SCAN
              </button>
            )}
          </div>
        )}
        {snap && snap.screen === "play" && snap.phase === "flight" && !snap.modal && !snap.cinema && (
          <Waypoint engineRef={engineRef} name={DESTS[snap.destination].name} />
        )}
        {snap?.cinema && <Cinema snap={snap} act={act} engineRef={engineRef} canvasRef={canvasRef} />}
      </div>
    </main>
  );
}

function CheckMark() {
  return <span className="text-bg">→</span>;
}

function Menu({ snap, act }: { snap: Snap; act: (fn: (e: Spacebound) => void) => void }) {
  return (
    <div className="flex h-full items-stretch">
      <Panel compact>
        <Mark />
        <p className="sb-hide-short text-sm leading-relaxed text-muted">
          Walk the gantry, earn the range, and bring the ship home. Distances are compressed so a transfer
          takes minutes, not months.
        </p>
        <p className="font-display text-lg text-primary">
          {formatInt(snap.credits)} CR
          {snap.store.allowed && <span className="ml-3 text-accent">◆ {formatInt(snap.store.nova)}</span>}
        </p>
        {snap.confirmNew ? (
          <>
            <p className="text-sm text-fg">Starting fresh replaces the saved mission.</p>
            <div className="sb-menu-main grid gap-4">
              <Cmd tone="accent" onClick={() => act((e) => e.newGame())}>
                Start fresh <Play className="size-5" />
              </Cmd>
              <Cmd onClick={() => act((e) => e.cancelNew())}>Keep save</Cmd>
            </div>
          </>
        ) : (
          // ui-review-v1: saved game ho to Continue pehle (orange), New Game uske saath
          <div className="sb-menu-main grid gap-4">
            {snap.started ? (
              <>
                <Cmd tone="accent" onClick={() => act((e) => e.continueGame())}>
                  Continue <Rocket className="size-5" />
                </Cmd>
                <Cmd onClick={() => act((e) => e.requestNew())}>
                  New Game <Play className="size-5" />
                </Cmd>
              </>
            ) : (
              <Cmd tone="accent" onClick={() => act((e) => e.requestNew())}>
                New Game <Play className="size-5" />
              </Cmd>
            )}
          </div>
        )}
        <div className="sb-menu-grid flex flex-col gap-4">
          <Cmd onClick={() => act((e) => e.open("garage"))}>
            Spacecraft Garage <Gauge className="size-5" />
          </Cmd>
          {snap.store.allowed && (
            <Cmd
              onClick={() => {
                storeStartTab("deals");
                act((e) => e.open("store"));
              }}
            >
              Store <ShoppingBag className="size-5" />
            </Cmd>
          )}
          <Cmd onClick={() => act((e) => e.open("missions"))}>
            Missions <Award className="size-5" />
          </Cmd>
          <Cmd onClick={() => act((e) => e.open("solar"))}>
            Solar Chart <Compass className="size-5" />
          </Cmd>
          <Cmd onClick={() => act((e) => e.open("settings"))}>
            Settings <Settings className="size-5" />
          </Cmd>
          <Cmd onClick={() => act((e) => e.open("credits"))}>
            Credits <Info className="size-5" />
          </Cmd>
        </div>
        <p className="sb-hide-short text-xs leading-relaxed text-muted">
          Pad: WASD move, A/D turn, Shift run, Space jump, mouse look, E board. Flight: W/S throttle, A/D yaw,
          arrows pitch, Space/Shift RCS, V level, C camera.
        </p>
      </Panel>
    </div>
  );
}

function Garage({ snap, act }: { snap: Snap; act: (fn: (e: Spacebound) => void) => void }) {
  const ship = SHIPS[snap.inspect];
  const up = snap.upgrades[snap.inspect];
  const stats = shipStats(snap.inspect, up);
  const unlocked = isShipUnlocked(snap.done, ship);
  const owned = snap.owned.includes(ship.id);
  // garage-split-v1: ek taraf ship (3D, left/top half), dusri taraf uski saari details. Neeche ship chunne ki patti.
  const frac = (v: number, f: (s: (typeof SHIP_LIST)[number]) => number): number => Math.min(1, v / Math.max(...SHIP_LIST.map(f)));
  return (
    <div className="sb-garage">
      <aside className="sb-garage-side pointer-events-auto flex flex-col gap-3 overflow-y-auto bg-bg/90 p-4 backdrop-blur-md sm:p-6">
        <div className="sb-head flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-sm tracking-widest text-primary">{ship.category}</p>
            <h2 className="font-display text-4xl uppercase">{ship.name}</h2>
          </div>
          <button type="button" className="min-h-11 min-w-11 border border-line px-3" onClick={() => act((e) => e.back())}>
            <X className="size-5" />
          </button>
        </div>
        <p className="sb-clamp-2 text-sm text-muted">{ship.blurb}</p>
        <p className="font-display text-lg text-primary">{formatInt(snap.credits)} CR</p>
        <div className="sb-garage-stats">
          <Stat label="Range" value={km(stats.range)} frac={frac(stats.range, (s) => s.range)} />
          <Stat label="Max speed" value={mps(stats.speed)} frac={frac(stats.speed, (s) => s.speed)} />
          <Stat label="Fuel" value={`${Math.round(stats.fuel)} units`} frac={frac(stats.fuel, (s) => s.fuel)} />
          <Stat label="Thrust" value={stats.accel.toFixed(1)} frac={frac(stats.accel, (s) => s.accel)} />
          <Stat label="Crew" value={String(ship.crew)} icon={<Users className="size-4" />} frac={frac(ship.crew, (s) => s.crew)} />
          <Stat label="Cargo" value={String(ship.cargo)} frac={frac(ship.cargo, (s) => s.cargo)} />
          <Stat label="Life support" value={formatClock(stats.life)} icon={<Timer className="size-4" />} frac={frac(stats.life, (s) => s.life)} />
        </div>
        <p className="sb-hide-short text-xs text-muted">Drag the ship to rotate. Scroll to zoom. Nav upgrades add 5% range per level.</p>
        {/* panels-compact-v1: chhoti landscape screen par Select/Buy aur Sell ek line mein */}
        <div className="sb-garage-actions grid gap-2">
          {owned ? (
            <Cmd tone="accent" onClick={() => act((e) => e.selectShip(ship.id))}>
              {snap.selected === ship.id ? "On the pad" : "Select ship"} <Rocket className="size-5" />
            </Cmd>
          ) : ship.premium ? (
            // store-v1: exclusive ship sirf Store se
            snap.store.allowed ? (
              <Cmd tone="accent" onClick={() => openStoreShips(act)}>
                ◆ {formatInt(ship.premium)} · Store
              </Cmd>
            ) : (
              <Cmd onClick={() => act((e) => e.buy(ship.id))}>Store exclusive</Cmd>
            )
          ) : unlocked ? (
            <Cmd tone="accent" onClick={() => act((e) => e.buy(ship.id))}>
              Buy {formatInt(ship.price)} CR
            </Cmd>
          ) : (
            <>
              <Cmd onClick={() => act((e) => e.buy(ship.id))}>
                Locked · {MISSIONS.find((m) => m.id === ship.unlock)?.name ?? "Mission"}
              </Cmd>
              {snap.store.allowed && novaPrice(ship.id) !== null && (
                <Cmd onClick={() => openStoreShips(act)}>Unlock now ◆ {formatInt(novaPrice(ship.id) ?? 0)}</Cmd>
              )}
            </>
          )}
          {owned && snap.selected !== ship.id && !snap.store.paid.includes(ship.id) && (
            <Cmd onClick={() => act((e) => e.sell(ship.id))}>Sell for {formatInt(Math.round(ship.price * 0.5))} CR</Cmd>
          )}
        </div>
        {owned && (
          <div className="sb-garage-ups grid gap-2">
            <UpgradeRow slot="engine" label="Engine" level={up.engine} ship={ship.id} credits={snap.credits} act={act} />
            <UpgradeRow slot="tank" label="Fuel tank" level={up.tank} ship={ship.id} credits={snap.credits} act={act} />
            <UpgradeRow slot="nav" label="Navigation" level={up.nav} ship={ship.id} credits={snap.credits} act={act} />
          </div>
        )}
        {owned && snap.store.allowed && <LookPicker snap={snap} act={act} />}
      </aside>
      <div className="sb-garage-view">
        <div className="sb-garage-strip pointer-events-auto">
          {SHIP_LIST.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => act((e) => e.setInspect(s.id))}
              className={
                "shrink-0 bg-bg/80 px-3 py-2 text-left backdrop-blur-md " +
                (s.id === snap.inspect ? "border border-primary" : "border border-line")
              }
            >
              <span className="block font-display text-lg uppercase leading-tight">{s.name}</span>
              <span className="block text-xs text-muted">
                {snap.owned.includes(s.id)
                  ? "Owned"
                  : s.premium
                    ? "Exclusive"
                    : isShipUnlocked(snap.done, s)
                      ? `${formatInt(s.price)} CR`
                      : "Locked"}{" "}
                · {km(s.range)}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

const hex = (n: number): string => "#" + n.toString(16).padStart(6, "0");

/** looks-v1: paint and sticker for the ship in the garage. Stock is free; the rest cost Nova. Cosmetic only. */
function LookPicker({ snap, act }: { snap: Snap; act: (fn: (e: Spacebound) => void) => void }) {
  const { shown, saved, cost, owned } = snap.looks;
  const nova = snap.store.nova;
  const changed = shown.paint !== saved.paint || shown.sticker !== saved.sticker;
  const label = (id: string, price: number) => (price === 0 ? "Free" : owned.includes(id) ? "Owned" : "");
  const chip = (active: boolean) =>
    "flex min-h-11 items-center gap-2 border px-2 py-1 text-left " + (active ? "border-primary bg-primary/15" : "border-line bg-surface");
  return (
    <div className="sb-garage-looks grid gap-2">
      <p className="font-display text-sm tracking-widest text-primary">PAINT</p>
      <div className="flex flex-wrap gap-2">
        {PAINTS.map((p) => (
          <button key={p.id} type="button" className={chip(shown.paint === p.id)} onClick={() => act((e) => e.previewLook({ paint: p.id }))}>
            <span
              className="size-5 shrink-0 border border-line"
              style={{
                background:
                  p.id === "stock"
                    ? "linear-gradient(135deg, #e7eef2 50%, #e8893a 50%)"
                    : `linear-gradient(135deg, ${hex(p.hull)} 50%, ${hex(p.accent)} 50%)`,
              }}
            />
            <span className="text-xs leading-tight">
              <span className="block">{p.name}</span>
              <span className="block text-muted">
                {label(p.id, p.nova) || (
                  <span className="inline-flex items-center gap-1">
                    <Gem className="size-3" />
                    {formatInt(p.nova)}
                  </span>
                )}
              </span>
            </span>
          </button>
        ))}
      </div>
      <p className="font-display text-sm tracking-widest text-primary">STICKER</p>
      <div className="flex flex-wrap gap-2">
        {STICKERS.map((st) => (
          <button key={st.id} type="button" className={chip(shown.sticker === st.id)} onClick={() => act((e) => e.previewLook({ sticker: st.id }))}>
            <span className="text-xs leading-tight">
              <span className="block">{st.name}</span>
              <span className="block text-muted">
                {label(st.id, st.nova) || (
                  <span className="inline-flex items-center gap-1">
                    <Gem className="size-3" />
                    {formatInt(st.nova)}
                  </span>
                )}
              </span>
            </span>
          </button>
        ))}
      </div>
      {changed && (
        <div className="grid grid-cols-2 gap-2">
          <Cmd onClick={() => act((e) => e.cancelLook())}>Undo</Cmd>
          {cost === 0 ? (
            <Cmd tone="accent" onClick={() => act((e) => e.confirmLook())}>
              Equip
            </Cmd>
          ) : nova >= cost ? (
            <Cmd tone="accent" onClick={() => act((e) => e.confirmLook())}>
              Buy ◆ {formatInt(cost)}
            </Cmd>
          ) : (
            <Cmd
              tone="accent"
              onClick={() => {
                storeStartTab("nova");
                act((e) => e.open("store"));
              }}
            >
              Need ◆ {formatInt(cost - nova)} · Store
            </Cmd>
          )}
        </div>
      )}
      <p className="text-xs text-muted">Looks are only for show. They never change speed, fuel or range.</p>
    </div>
  );
}

/** store-v1: Garage se Store ka Ships tab kholo. */
function openStoreShips(act: (fn: (e: Spacebound) => void) => void): void {
  storeStartTab("ships");
  act((e) => e.open("store"));
}

function UpgradeRow({
  slot,
  label,
  level,
  ship,
  credits,
  act,
}: {
  slot: keyof Upgrade;
  label: string;
  level: number;
  ship: ShipId;
  credits: number;
  act: (fn: (e: Spacebound) => void) => void;
}) {
  const cost = level >= 3 ? 0 : upgradeCost(ship, level);
  return (
    <button
      type="button"
      onClick={() => act((e) => e.upgrade(slot))}
      className="flex min-h-11 items-center justify-between border border-line px-3 text-left text-sm"
    >
      <span>
        {label} {level}/3
      </span>
      <span className={cost > credits ? "text-accent" : "text-primary"}>{level >= 3 ? "Max" : `${formatInt(cost)} CR`}</span>
    </button>
  );
}

function Stat({ label, value, icon, frac }: { label: string; value: string; icon?: React.ReactNode; frac?: number }) {
  return (
    <div className="border-b border-line py-1 text-sm">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-muted">
          {icon}
          {label}
        </span>
        <span className="font-display text-lg text-fg">{value}</span>
      </div>
      {frac !== undefined && (
        <div className="mt-0.5 h-0.5 w-full bg-line">
          <div className="h-full bg-primary" style={{ width: `${Math.round(frac * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

function Solar({ snap, act }: { snap: Snap; act: (fn: (e: Spacebound) => void) => void }) {
  const focus = DESTS[snap.chartFocus];
  const stats = shipStats(snap.selected, snap.upgrades[snap.selected]);
  const reach = stats.range + 0.01 >= focus.route;
  const gate = gateShip(focus.route);
  return (
    <div className="flex h-full flex-col sm:flex-row-reverse">
      <aside className="pointer-events-auto max-h-[62%] w-full overflow-y-auto bg-bg/90 p-4 backdrop-blur-md sm:max-h-full sm:max-w-md sm:border-l sm:border-line sm:p-6 sb-side sb-pane">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-4xl uppercase">Solar chart</h2>
          <button type="button" className="min-h-11 min-w-11 border border-line px-3" onClick={() => act((e) => e.back())}>
            <X className="size-5" />
          </button>
        </div>
        <p className="sb-hide-short mt-2 text-sm text-muted">Drag to orbit the chart. Click a planet or a galaxy, and zoom out to find the galaxies. The orrery is not to scale. Route ratings are.</p>
        <p className="mt-3 font-display text-sm tracking-widest text-primary">{SHIPS[snap.selected].name}</p>
        <p className="text-sm text-fg">Certified range {km(stats.range)}</p>
        {/* minimap-v1: orange marker on the chart */}
        <p className="text-sm text-accent">▼ You: {snap.shipWhere}</p>
        {snap.chartSun ? (
          <div className="mt-3 border border-line p-3">
            <h3 className="font-display text-3xl uppercase">{SUN_GUIDE.name}</h3>
            <p className="mt-2 text-sm text-muted">{SUN_GUIDE.summary}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
              {SUN_GUIDE.lines.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          </div>
        ) : (
        <div className="mt-3 border border-line p-3">
          <h3 className="font-display text-3xl uppercase">{focus.name}</h3>
          <p className="mt-2 text-sm text-muted">{focus.blurb}</p>
          <p className="mt-2 text-sm">Route rating {km(focus.route)}</p>
          {reach ? (
            <p className="mt-2 text-sm text-primary">Selected ship can fly this route.</p>
          ) : (
            <p className="mt-2 text-sm text-accent">
              {SHIPS[snap.selected].name} cannot reach this. Requires {gate.name} ({gate.category}) or a ship with {km(focus.route)} of range.
            </p>
          )}
          <div className="mt-3">
            <Cmd tone={reach ? "accent" : "ghost"} onClick={() => act((e) => e.setDest(focus.id))}>
              {reach ? "Set destination" : "Check requirement"} <Navigation className="size-5" />
            </Cmd>
          </div>
        </div>
        )}
        <div className="sb-grid-2 mt-3 grid gap-2">
          {DEST_LIST.map((id) => (
            <DestRow key={id} id={id} snap={snap} act={act} />
          ))}
          <button
            type="button"
            onClick={() => act((e) => e.focusSun())}
            className={snap.chartSun ? "min-h-11 border border-primary px-3 py-2 text-left" : "min-h-11 border border-line px-3 py-2 text-left"}
          >
            <span className="font-display text-lg uppercase">Sun</span>
            <span className="block text-xs text-muted">Star · not a destination</span>
          </button>
        </div>
      </aside>
    </div>
  );
}

function DestRow({
  id,
  snap,
  act,
}: {
  id: DestId;
  snap: Snap;
  act: (fn: (e: Spacebound) => void) => void;
}) {
  const dest = DESTS[id];
  const stats = shipStats(snap.selected, snap.upgrades[snap.selected]);
  const open = stats.range + 0.01 >= dest.route;
  return (
    <button
      type="button"
      onClick={() => act((e) => e.focusChart(id))}
      className={
        id === snap.chartFocus
          ? "min-h-11 border border-primary px-3 py-2 text-left"
          : "min-h-11 border border-line px-3 py-2 text-left"
      }
    >
      <span className="font-display text-lg uppercase">{dest.name}</span>
      <span className="block text-xs text-muted">
        {open ? "Open" : "Locked"} · {km(dest.route)}
        {snap.destination === id ? " · targeted" : ""}
      </span>
    </button>
  );
}

function Toggle({ label, on, onClick }: { label: React.ReactNode; on: boolean; onClick: () => void }) {
  // panels-compact-v1: settings ka on/off button. Lambi line ki jagah chhota label + ON/OFF pill.
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className="sb-toggle flex min-h-11 items-center justify-between gap-2 border border-line px-3 text-left"
      onClick={onClick}
    >
      <span className="flex min-w-0 items-center gap-2">{label}</span>
      <span
        className={
          "sb-pill shrink-0 border px-2 font-display text-sm uppercase " + (on ? "border-primary text-primary" : "border-line text-muted")
        }
      >
        {on ? "On" : "Off"}
      </span>
    </button>
  );
}

function SettingsPanel({ snap, act }: { snap: Snap; act: (fn: (e: Spacebound) => void) => void }) {
  const s = snap.settings;
  return (
    <div className="flex h-full justify-end">
      <Panel cls="sb-panel-wide sb-settings sb-pane">
        <div className="sb-head flex items-center justify-between">
          <h2 className="font-display text-4xl uppercase">Settings</h2>
          <button type="button" className="min-h-11 min-w-11 border border-line px-3" onClick={() => act((e) => e.back())}>
            <X className="size-5" />
          </button>
        </div>
        <label className="grid gap-2 text-sm text-muted">
          Master volume {Math.round(s.volume * 100)}%
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={s.volume}
            onChange={(e) => act((en) => en.setSettings({ volume: Number(e.target.value) }))}
          />
        </label>
        <Toggle
          label={
            <>
              {s.muted ? <VolumeX className="size-5 shrink-0" /> : <Volume2 className="size-5 shrink-0" />} Sound
            </>
          }
          on={!s.muted}
          onClick={() => act((e) => e.setSettings({ muted: !s.muted }))}
        />
        <Toggle label="Ambient drone" on={s.ambient} onClick={() => act((e) => e.setSettings({ ambient: !s.ambient }))} />
        <Toggle label="Landing assist" on={s.assist} onClick={() => act((e) => e.setSettings({ assist: !s.assist }))} />
        <Toggle label="Left-handed" on={s.leftHanded} onClick={() => act((e) => e.setSettings({ leftHanded: !s.leftHanded }))} />
        <Toggle label="Haptics" on={s.haptics} onClick={() => act((e) => e.setSettings({ haptics: !s.haptics }))} />
        <Toggle label="Camera lock" on={s.camLock} onClick={() => act((e) => e.setSettings({ camLock: !s.camLock }))} />
        <label className="grid gap-2 text-sm text-muted">
          Free camera speed {Math.round(s.lookSens * 100)}%
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.1}
            value={s.lookSens}
            onChange={(e) => act((en) => en.setSettings({ lookSens: Number(e.target.value) }))}
          />
        </label>
        <label className="grid gap-2 text-sm text-muted">
          Touch button size {Math.round(s.touchScale * 100)}%
          <input
            type="range"
            min={0.8}
            max={1.4}
            step={0.1}
            value={s.touchScale}
            onChange={(e) => act((en) => en.setSettings({ touchScale: Number(e.target.value) }))}
          />
        </label>
        <label className="grid gap-2 text-sm text-muted">
          Look sensitivity
          <input
            type="range"
            min={0.0008}
            max={0.006}
            step={0.0001}
            value={s.sens}
            onChange={(e) => act((en) => en.setSettings({ sens: Number(e.target.value) }))}
          />
        </label>
        <button type="button" className="min-h-11 border border-line px-3 text-left" onClick={() => act((e) => e.replayHints())}>
          Replay first-time tips
        </button>
        <div className="sb-quality grid gap-1">
          <p className="text-sm text-muted">Graphics (low = smoother on phones)</p>
          <div className="grid grid-cols-3 gap-2">
            {(["low", "medium", "high"] as const).map((q) => (
              <button
                key={q}
                type="button"
                className={
                  s.quality === q
                    ? "min-h-11 border border-primary font-display uppercase"
                    : "min-h-11 border border-line font-display uppercase"
                }
                onClick={() => act((e) => e.setSettings({ quality: q }))}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
        {snap.confirmReset ? (
          <div className="sb-reset grid gap-2">
            <p className="text-sm text-accent">This wipes credits, ships, and missions on this device.</p>
            <Cmd tone="accent" onClick={() => act((e) => e.resetProgress())}>
              Confirm reset <RotateCcw className="size-5" />
            </Cmd>
            <Cmd onClick={() => act((e) => e.cancelReset())}>Cancel</Cmd>
          </div>
        ) : (
          <div className="grid">
            <Cmd onClick={() => act((e) => e.requestReset())}>
              Reset progress <RotateCcw className="size-5" />
            </Cmd>
          </div>
        )}
      </Panel>
    </div>
  );
}

function Credits({ act }: { act: (fn: (e: Spacebound) => void) => void }) {
  return (
    <div className="flex h-full">
      <Panel cls="sb-panel-wide sb-credits">
        <div className="sb-head flex items-center justify-between">
          <h2 className="font-display text-4xl uppercase">Credits</h2>
          <button type="button" className="min-h-11 min-w-11 border border-line px-3" onClick={() => act((e) => e.back())}>
            <X className="size-5" />
          </button>
        </div>
        <div className="sb-credits-body grid gap-4">
          <p className="text-sm leading-relaxed text-muted">
            SPACEBOUND: BEYOND EARTH is an original flight sim. Northline Launch Complex and the Vesper fleet are
            fictional. The scale of the solar system is compressed on purpose so you can fly, land, and walk the
            surface in one sitting. Nothing here is a physical ephemeris.
          </p>
          <p className="text-sm leading-relaxed text-muted">
            Ships unlock as you finish missions. Credits buy hulls, fuel, and upgrades. A ship that is short on
            range cannot be pointed at a farther world, no matter how the chart is spun.
          </p>
        </div>
        <Cmd onClick={() => act((e) => e.back())}>Return</Cmd>
      </Panel>
    </div>
  );
}

function Pause({ snap, act }: { snap: Snap; act: (fn: (e: Spacebound) => void) => void }) {
  return (
    <div className="flex h-full items-center justify-center p-4">
      <div className="pointer-events-auto w-full max-w-md border border-line bg-bg/95 p-6 sb-pause">
        <h2 className="font-display text-4xl uppercase">Hold</h2>
        <p className="mt-2 text-sm text-muted">{snap.objective}</p>
        <div className="sb-grid-2 mt-4 grid gap-2">
          <Cmd tone="accent" onClick={() => act((e) => e.resumePlay())}>
            Resume <Play className="size-5" />
          </Cmd>
          <Cmd onClick={() => act((e) => e.open("solar"))}>
            Solar chart <MapIcon className="size-5" />
          </Cmd>
          <Cmd
            onClick={() =>
              act((e) => {
                e.resumePlay();
                e.cinemaEnter();
              })
            }
          >
            Save to gallery <Camera className="size-5" />
          </Cmd>
          {snap.phase === "flight" && (
            <Cmd
              onClick={() =>
                act((e) => {
                  e.resumePlay();
                  e.cinemaTravel();
                })
              }
            >
              Cinema travel <Rocket className="size-5" />
            </Cmd>
          )}
          {snap.phase === "flight" && (
            <Cmd onClick={() => act((e) => e.toggleCam())}>
              {snap.cam === "cockpit" ? "Chase view" : "Cockpit view"} <Eye className="size-5" />
            </Cmd>
          )}
          {snap.phase === "pad" && (
            <Cmd onClick={() => act((e) => e.open("garage"))}>
              Garage <Gauge className="size-5" />
            </Cmd>
          )}
          {(snap.phase === "flight" || snap.phase.startsWith("surface")) && (
            <Cmd onClick={() => act((e) => e.abortToOrbit())}>Abort to Earth orbit</Cmd>
          )}
          {snap.contracts.active && (
            <Cmd onClick={() => act((e) => e.open("missions"))}>
              Contract: {snap.contracts.active.title}
            </Cmd>
          )}
          <Cmd onClick={() => act((e) => e.open("settings"))}>
            Settings <Settings className="size-5" />
          </Cmd>
          <Cmd onClick={() => act((e) => e.open("menu"))}>Main menu</Cmd>
        </div>
      </div>
    </div>
  );
}

function Hud({
  snap,
  act,
  engineRef,
}: {
  snap: Snap;
  act: (fn: (e: Spacebound) => void) => void;
  engineRef: React.RefObject<Spacebound | null>;
}) {
  const fuelPct = Math.max(0, Math.min(100, (snap.fuel / Math.max(1, snap.fuelMax)) * 100));
  const flight = snap.phase === "flight" || snap.phase === "liftoff";
  const surface = snap.phase.startsWith("surface");
  const cockpit = snap.phase === "cockpit" || snap.phase === "surfaceCockpit";
  return (
    <>
      {snap.atmo && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: "radial-gradient(ellipse at 50% 55%, transparent 40%, " + snap.atmo.tint + " 150%)",
            opacity: Math.min(0.5, 0.12 + snap.atmo.depth * 0.38),
          }}
        />
      )}
      <div className="absolute left-4 top-4 flex max-w-xs flex-col gap-2 sm:left-6 sm:top-6 sb-hudcol">
        <div className="border border-line bg-bg/80 p-3 backdrop-blur-md sb-obj">
          <p className="font-display text-xs tracking-widest text-accent">OBJECTIVE</p>
          <p className="font-display text-2xl uppercase leading-none">{snap.objective}</p>
          <p className="sb-obj-detail mt-2 text-xs leading-relaxed text-muted">{snap.detail}</p>
        </div>
        <ContractHud snap={snap} />
      </div>
      {/* minimap-v1: right column = [mini-map | target box], landing zones neeche. Pehle sab absolute the aur ek doosre par aa jate. */}
      <div className="pointer-events-none absolute right-4 top-4 flex flex-col items-end gap-2 sm:right-6 sm:top-6 sb-rightcol">
        <div className="flex items-start gap-2">
          {(snap.phase === "flight" || snap.phase === "eva") && (
            <MiniMap
              engineRef={engineRef}
              name={DESTS[snap.destination].name}
              onOpen={() =>
                act((e) => {
                  haptic.tap();
                  e.pause();
                  e.open("solar");
                })
              }
            />
          )}
          <div className="border border-line bg-bg/80 p-3 text-right backdrop-blur-md sb-dest">
            <p className="font-display text-xs tracking-widest text-primary">{DESTS[snap.destination].name}</p>
            <p className="font-display text-xl">{formatClock(snap.life)} LIFE</p>
            {snap.phase === "flight" && <p className="text-xs text-muted">{km(snap.destDist)} to target</p>}
          </div>
        </div>
        {/* cinema-v1: desktop entry point (phones use pause > Save to gallery, the top row is already full) */}
        <button
          type="button"
          aria-label="Save to gallery"
          className="pointer-events-auto sb-cin-hud"
          onClick={() =>
            act((e) => {
              haptic.tap();
              e.cinemaEnter();
            })
          }
        >
          <Camera className="size-4" /> PHOTO
        </button>
        {flight && snap.zones && <ZonePanel zones={snap.zones} />}
      </div>
      {flight && snap.freeCam && (
        <p className="pointer-events-none absolute left-1/2 top-[8.5rem] -translate-x-1/2 whitespace-nowrap font-display text-xs tracking-widest text-muted">
          FREE CAM{touchHint() ? " · DOUBLE-TAP TO RESET" : ""}
        </p>
      )}
      {snap.countdown !== null && (
        <p className="absolute left-1/2 top-24 -translate-x-1/2 font-display text-7xl text-accent sb-countdown">{snap.countdown}</p>
      )}
      {cockpit && (
        <div className="pointer-events-auto absolute bottom-24 left-1/2 w-full max-w-md -translate-x-1/2 border border-line bg-bg/90 p-4 sm:bottom-8 sb-preflight">
          <p className="font-display tracking-widest text-primary">PREFLIGHT</p>
          <div className="sb-grid-2 mt-3 grid gap-2">
            <CheckBtn on={snap.checks.fuel} label={`Tanks ${Math.round(fuelPct)}%`} onClick={() => act((e) => e.confirmCheck("fuel"))} />
            <CheckBtn on={snap.checks.eng} label="Arm engines" onClick={() => act((e) => e.confirmCheck("eng"))} />
            <CheckBtn
              on={snap.checks.nav}
              label={`Nav ${DESTS[snap.destination].name}`}
              onClick={() => act((e) => e.confirmCheck("nav"))}
            />
            <Cmd tone="accent" onClick={() => act((e) => e.requestLaunch())}>
              Ignite countdown <Rocket className="size-5" />
            </Cmd>
            {snap.docked && (
              <Cmd onClick={() => act((e) => e.refuel())}>
                Refuel {snap.refuelPrice > 0 ? `${formatInt(snap.refuelPrice)} CR` : "full"}
              </Cmd>
            )}
          </div>
          <p className="sb-hide-short mt-3 text-xs text-muted">W/S throttle · A/D yaw left/right · ↑/↓ pitch · Space/Shift RCS · P autopilot · V level wings · C camera · right-drag look · wheel zoom · Esc hold</p>
        </div>
      )}
      {flight && (
        <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 gap-4 border border-line bg-bg/80 px-4 py-3 backdrop-blur-md sb-readouts">
          <Readout label="ALT" value={km(snap.altitude)} />
          <Readout label="VEL" value={mps(snap.speed)} />
          <Readout label="CLIMB" value={mps(snap.climb)} />
          <div className="min-w-24">
            <p className="text-xs text-muted">FUEL</p>
            <div className="mt-1 h-1.5 w-full bg-line">
              <div className="h-full bg-accent" style={{ width: `${fuelPct}%` }} />
            </div>
            <p className="font-display text-lg">{Math.round(fuelPct)}%</p>
          </div>
          <Readout label="THR" value={`${Math.round(snap.throttle * 100)}%`} />
        </div>
      )}
      {flight && (
        <p
          className={
            snap.autopilot
              ? "sb-status absolute bottom-28 left-1/2 -translate-x-1/2 font-display tracking-widest text-accent"
              : snap.envelope
              ? "sb-status absolute bottom-28 left-1/2 -translate-x-1/2 font-display tracking-widest text-primary"
              : "sb-status absolute bottom-28 left-1/2 -translate-x-1/2 font-display tracking-widest text-muted"
          }
        >
          {snap.autopilot
            ? "AUTOPILOT · " + (snap.autopilot === "climb" ? "CLIMBING" : snap.autopilot === "approach" ? "SLOWING FOR ARRIVAL" : "CRUISE") + (touchHint() ? "" : " · P")
            : snap.rangeLocked
            ? "RANGE LOCK"
            : snap.braking
              ? snap.climb < 0
                ? "ENTRY BRAKE"
                : "SPEED LIMIT"
              : snap.assistActive
                ? snap.envelope
                  ? "ASSIST · LANDING ENVELOPE"
                  : "LANDING ASSIST"
                : snap.envelope
                  ? "LANDING ENVELOPE"
                  : "FLY THE BEACON"}
        </p>
      )}
      {flight && snap.atmo && (
        <p className="pointer-events-none absolute bottom-36 left-1/2 -translate-x-1/2 whitespace-nowrap font-display text-xs tracking-widest text-primary sb-atmo-tag">
          {snap.atmo.name.toUpperCase()} {snap.atmo.label.toUpperCase()}
        </p>
      )}
      {surface && snap.phase === "surface" && (
        <div className={"absolute bottom-6 left-4 border border-line bg-bg/80 p-3 backdrop-blur-md sb-ox" + (snap.contracts.active ? " sb-ox-c" : "")}>
          <p className="text-xs text-muted">OXYGEN</p>
          <p className="font-display text-3xl">{Math.round(snap.ox)}%</p>
          <p className="text-xs text-muted">Suit {snap.ox > 35 ? "nominal" : snap.ox > 15 ? "caution" : "critical"}</p>
          <p className="mt-2 text-xs text-muted">Ship {Math.round(snap.shipDist)} m · Samples {Math.min(3, snap.sampleCount)}/3</p>
        </div>
      )}
      {snap.phase === "eva" && snap.eva && (
        <>
          <div className="absolute bottom-6 left-4 border border-line bg-bg/80 p-3 backdrop-blur-md sb-ox">
            <p className="text-xs text-muted">SHUTTLE RANGE</p>
            <p className="font-display text-3xl">{Math.round(snap.eva.range)} m</p>
            {!snap.contracts.active?.oxygen && <p className="text-xs text-muted">OXYGEN {Math.round(snap.ox)}%</p>}
            <div className="mt-1 h-1.5 w-32 bg-line">
              <div
                className={"h-full " + (snap.eva.drain > 1.05 ? "bg-danger" : "bg-primary")}
                style={{ width: `${Math.min(100, (snap.eva.range / snap.eva.max) * 100)}%` }}
              />
            </div>
            <p className={"mt-1 text-xs " + (snap.eva.drain > 1.05 ? "text-danger" : "text-muted")}>
              {snap.eva.drain > 1.05 ? `Oxygen draining ${snap.eva.drain.toFixed(1)}x. Head back.` : "Within safe range"}
            </p>
          </div>
          {snap.eva.range > snap.eva.safe * 0.8 && (
            <div className="pointer-events-none absolute left-1/2 top-1/3 -translate-x-1/2 text-center text-accent">
              <div className="text-4xl leading-none" style={{ transform: `rotate(${snap.eva.arrow}rad)` }}>
                ▲
              </div>
              <p className="text-xs uppercase">Shuttle</p>
            </div>
          )}
          {snap.eva.holding && (
            <div className="pointer-events-none absolute bottom-24 left-1/2 h-2 w-56 -translate-x-1/2 border border-line bg-bg/80">
              <div className="h-full bg-primary" style={{ width: `${Math.round(snap.eva.hold * 100)}%` }} />
            </div>
          )}
        </>
      )}
      {snap.prompt && (
        <p className="absolute bottom-6 left-1/2 -translate-x-1/2 border border-accent bg-bg/90 px-4 py-2 font-display text-xl uppercase tracking-wide sb-prompt">
          {snap.prompt}
        </p>
      )}
      {(snap.phase === "pad" || snap.phase === "surface") && !snap.prompt && (
        <p className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 text-xs text-muted sm:block sb-hide-short">
          Click the scene to look · WASD · A turns left · E interact
        </p>
      )}
    </>
  );
}


// minimap-v1: landing zone panel ab right column ka hissa hai (pehle absolute top-28).
function ZonePanel({ zones }: { zones: NonNullable<Snap["zones"]> }) {
  return (
    <div className="pointer-events-none min-w-36 border border-line bg-bg/80 p-2 text-right backdrop-blur-md sb-zone">
          <p className="font-display text-xs tracking-widest text-primary">
            LANDING ZONES {zones.found}/{zones.total}
          </p>
          {zones.target ? (
            <div className="mt-1 flex items-center justify-end gap-2">
              <div>
                <p className={zones.target.near ? "font-display text-sm uppercase text-[#4ade80]" : "font-display text-sm uppercase"}>
                  {zones.target.name}
                </p>
                <p className="text-xs text-muted">
                  {zones.target.inside ? "IN ZONE" : zones.target.kind.toUpperCase() + " · " + km(zones.target.dist)}
                </p>
              </div>
              <svg
                viewBox="0 0 24 24"
                className={zones.target.near ? "size-7 text-[#4ade80]" : "size-7 text-primary"}
                style={{ transform: "rotate(" + Math.round((zones.target.angle * 180) / Math.PI) + "deg)" }}
              >
                <path d="M12 3 L19 20 L12 16 L5 20 Z" fill="currentColor" />
              </svg>
            </div>
          ) : (
            <p className="mt-1 text-xs text-muted">No zone found yet</p>
          )}
          <p className="text-xs text-muted">Scan in {Math.ceil(zones.scanIn)}s · R</p>
        </div>
  );
}

function touchHint(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
}

function Tips({
  snap,
  act,
  touch,
}: {
  snap: Snap;
  act: (fn: (e: Spacebound) => void) => void;
  touch: boolean;
}) {
  const hint = pickHint({
    phase: snap.phase,
    prompt: snap.prompt,
    landing: snap.assistActive || (snap.envelope && snap.climb < -0.3),
    touch,
    seen: snap.hints,
  });
  const id = hint?.id ?? null;
  const actRef = useRef(act);
  actRef.current = act;
  const prev = useRef<string | null>(null);
  // A tip counts as seen once it was shown and the moment has passed (or after a few seconds).
  useEffect(() => {
    const last = prev.current;
    prev.current = id;
    if (last && last !== id) actRef.current((e) => e.markHint(last));
    if (!id) return;
    const t = window.setTimeout(() => actRef.current((e) => e.markHint(id)), 9000);
    return () => window.clearTimeout(t);
  }, [id]);
  if (!hint) return null;
  return (
    <button
      type="button"
      className="pointer-events-auto absolute left-1/2 top-[7.5rem] max-w-[18rem] -translate-x-1/2 border border-primary bg-bg/90 px-4 py-2 text-left text-sm text-fg sb-tip"
      onClick={() => act((e) => e.markHint(hint.id))}
    >
      <span className="block font-display text-xs tracking-widest text-primary">TIP</span>
      {hint.text}
      <span className="mt-1 block text-xs text-muted">Tap to dismiss</span>
    </button>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="font-display text-2xl leading-none tabular-nums">{value}</p>
    </div>
  );
}

function CheckBtn({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 items-center justify-between border border-line px-3 text-left">
      <span>{label}</span>
      <span className={on ? "text-primary" : "text-muted"}>{on ? "SET" : "CHECK"}</span>
    </button>
  );
}

// phone-fix-dpad-v1
function Touch({ snap, act }: { snap: Snap; act: (fn: (e: Spacebound) => void) => void }) {
  const flight = snap.phase === "flight";
  const eva = snap.phase === "eva";
  // playtest-v1: cockpit / countdown / liftoff mein player seat par hai: joystick, JUMP, RUN ka koi kaam nahi
  const seated = /^(surface)?(cockpit|countdown|liftoff)$/i.test(snap.phase);
  const setStick = (x: number, y: number) => act((e) => e.input.setTouch({ x, y }));
  const scale = snap.settings.touchScale;
  return (
    <div
      className={
        snap.settings.leftHanded
          ? "pointer-events-none absolute inset-x-0 bottom-0 flex flex-row-reverse items-end justify-between p-4 pb-24 sb-touch"
          : "pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-24 sb-touch"
      }
      style={{ "--ts": scale } as React.CSSProperties}
    >
      {flight ? (
        <div className="pointer-events-auto grid grid-cols-3 gap-2">
          <span />
          <TouchBtn label="▲" hold onHold={(v) => act((e) => e.input.setTouch({ pitchUp: v }))} />
          <span />
          <TouchBtn label="◀" hold onHold={(v) => act((e) => e.input.setTouch({ x: v ? -1 : 0 }))} />
          <TouchBtn label="▼" hold onHold={(v) => act((e) => e.input.setTouch({ pitchDown: v }))} />
          <TouchBtn label="▶" hold onHold={(v) => act((e) => e.input.setTouch({ x: v ? 1 : 0 }))} />
        </div>
      ) : seated ? (
        <span />
      ) : (
        <Stick onChange={setStick} scale={scale} />
      )}
      <div className="pointer-events-auto grid grid-cols-2 gap-3">
        {eva ? (
          // eva-v1: tap = interact (airlock), hold = repair
          <TouchBtn
            label="E"
            hold
            onDown={() => act((e) => e.input.pulseInteract())}
            onHold={(v) => act((e) => e.input.setTouch({ interactHold: v }))}
          />
        ) : (
          <TouchBtn label="E" onDown={() => act((e) => e.input.pulseInteract())} />
        )}
        <TouchBtn label="C" onDown={() => act((e) => e.input.pulseCam())} />
        {eva ? (
          <>
            <TouchBtn label="UP" hold onHold={(v) => act((e) => e.input.setTouch({ rcsUp: v }))} />
            <TouchBtn label="DOWN" hold onHold={(v) => act((e) => e.input.setTouch({ rcsDown: v }))} />
          </>
        ) : flight ? (
          <>
            <TouchBtn label="THR+" hold onHold={(v) => act((e) => e.input.setTouch({ y: v ? 1 : 0 }))} />
            <TouchBtn label="THR-" hold onHold={(v) => act((e) => e.input.setTouch({ y: v ? -1 : 0 }))} />
            <TouchBtn label="RCS+" hold onHold={(v) => act((e) => e.input.setTouch({ rcsUp: v }))} />
            <TouchBtn label="RCS-" hold onHold={(v) => act((e) => e.input.setTouch({ rcsDown: v }))} />
          </>
        ) : seated ? null : (
          <>
            <TouchBtn label="JUMP" hold onHold={(v) => act((e) => e.input.setTouch({ jump: v }))} />
            <TouchBtn label="RUN" hold onHold={(v) => act((e) => e.input.setTouch({ run: v }))} />
          </>
        )}
      </div>
    </div>
  );
}

// joystick-fix-v1
function Stick({ onChange, scale }: { onChange: (x: number, y: number) => void; scale: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const activeId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const emit = (clientX: number, clientY: number) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let dx = (clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = -(clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) {
      dx /= len;
      dy /= len;
    }
    setKnob({ x: dx, y: dy });
    onChange(dx, dy);
  };
  const release = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeId.current !== e.pointerId) return;
    activeId.current = null;
    setKnob({ x: 0, y: 0 });
    onChange(0, 0);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };
  return (
    <div
      ref={ref}
      className="pointer-events-auto relative touch-none select-none rounded-full border border-line bg-bg/70"
      style={{ width: `${9 * scale}rem`, height: `${9 * scale}rem` }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (activeId.current !== null) return;
        e.preventDefault();
        haptic.tap();
        activeId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        emit(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activeId.current === e.pointerId) emit(e.clientX, e.clientY);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <span
        className="pointer-events-none absolute left-1/2 top-1/2 rounded-full bg-primary"
        style={{
          width: `${3.5 * scale}rem`,
          height: `${3.5 * scale}rem`,
          transform:
            "translate(calc(-50% + " + knob.x * 36 * scale + "px), calc(-50% + " + -knob.y * 36 * scale + "px))",
        }}
      />
    </div>
  );
}

function TouchBtn({
  label,
  onDown,
  hold,
  onHold,
}: {
  label: string;
  onDown?: () => void;
  hold?: boolean;
  onHold?: (down: boolean) => void;
}) {
  const end = () => {
    if (hold) onHold?.(false);
  };
  return (
    <button
      type="button"
      className="touch-none select-none rounded-xl border border-line bg-bg/80 px-4 font-display text-lg uppercase active:bg-primary/30"
      style={{ minHeight: "calc(4rem * var(--ts, 1))", minWidth: "calc(4rem * var(--ts, 1))" }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        e.preventDefault();
        haptic.tap();
        onDown?.();
        if (hold) onHold?.(true);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onPointerLeave={end}
    >
      {label}
    </button>
  );
}

function Waypoint({ engineRef, name }: { engineRef: React.RefObject<Spacebound | null>; name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const arrow = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const el = box.current;
      const e = engineRef.current;
      if (!el || !e) return;
      const p = e.projectTarget();
      if (!p) {
        el.style.opacity = "0";
        return;
      }
      const pos = placeWaypoint(p, window.innerWidth, window.innerHeight);
      // waypoint-v2: beech mein (ship ke upar) ho to halka aur bina label, taake view na chhupe. Distance mini-map par hai.
      const W = window.innerWidth;
      const H = window.innerHeight;
      const mid = !pos.off && Math.hypot(pos.x - W / 2, pos.y - H / 2) < Math.min(W, H) * 0.22;
      el.style.opacity = mid ? "0.5" : "1";
      if (label.current) label.current.style.display = mid ? "none" : "block";
      el.style.transform = "translate(" + Math.round(pos.x) + "px, " + Math.round(pos.y) + "px)";
      if (arrow.current) {
        arrow.current.style.display = pos.off ? "block" : "none";
        arrow.current.style.transform = "rotate(" + Math.round(pos.angle) + "deg)";
      }
      if (ring.current) ring.current.style.display = pos.off ? "none" : "block";
      if (label.current) label.current.textContent = name.toUpperCase() + " · " + km(p.dist);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [engineRef, name]);
  return (
    <div ref={box} className="pointer-events-none absolute left-0 top-0 z-20 opacity-0">
      <div className="flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
        <span ref={arrow} className="block text-3xl leading-none text-accent">▲</span>
        {/* minimap-v1: marker ship ke saamne bhi saaf dikhe (moti line, glow, halka pulse) */}
        <span ref={ring} className="block size-6 rotate-45 border-2 border-accent shadow-[0_0_8px_rgba(232,137,58,0.8)] sb-wp-pulse" />
        <span ref={label} className="whitespace-nowrap bg-bg/60 px-1.5 font-display text-xs tracking-widest text-accent" />
      </div>
    </div>
  );
}
