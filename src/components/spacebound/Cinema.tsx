// cinema-v1: director / photo mode.
// Freezes the sim, orbits the camera around the ship (or the astronaut on foot),
// grades the frame, and turns a shot into a branded, shareable postcard.
import { useEffect, useRef, useState } from "react";
import { Camera, Download, Eye, RotateCcw, Share2, Sparkles, X, ZoomIn, ZoomOut } from "lucide-react";
import type { Spacebound, Snap } from "@/game/engine";
import { BODIES, DESTS, SHIPS, km } from "@/game/catalog";
import { haptic } from "@/game/haptics";
import { LOOKS, buildPostcard, downloadPostcard, lookById, sharePostcard, type LookId } from "@/game/postcard";

export function Cinema({
  snap,
  act,
  engineRef,
  canvasRef,
}: {
  snap: Snap;
  act: (fn: (e: Spacebound) => void) => void;
  engineRef: React.RefObject<Spacebound | null>;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}) {
  const [look, setLook] = useState<LookId>("cinema");
  const [letterbox, setLetterbox] = useState(true);
  const [auto, setAuto] = useState(true);
  const [shot, setShot] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [hideUi, setHideUi] = useState(false);
  const [flash, setFlash] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);

  const live = snap.cinemaLive;
  const ship = SHIPS[snap.selected]?.name ?? "Shuttle";
  const place = live ? DESTS[snap.destination].name : BODIES[snap.body]?.name ?? "Deep space";

  // Live grade on the real canvas (captured separately in the compositor).
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.style.filter = lookById(look).css;
    return () => {
      c.style.filter = "";
    };
  }, [look, canvasRef]);

  useEffect(() => {
    if (!note) return;
    const t = window.setTimeout(() => setNote(null), 2600);
    return () => window.clearTimeout(t);
  }, [note]);

  const orbitStart = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    drag.current = { x: e.clientX, y: e.clientY };
    setAuto(false);
    engineRef.current?.cinemaAuto(false);
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture is best effort */
    }
  };
  const orbitMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    engineRef.current?.cinemaOrbit(e.clientX - d.x, e.clientY - d.y);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const orbitEnd = () => {
    drag.current = null;
  };

  const shoot = async () => {
    const e = engineRef.current;
    if (!e || busy) return;
    haptic.tap();
    setBusy(true);
    setFlash(true);
    window.setTimeout(() => setFlash(false), 240);
    try {
      const raw = e.cinemaShot();
      if (!raw) {
        setNote("Could not grab the frame on this device.");
        return;
      }
      const url = await buildPostcard({
        image: raw,
        ship,
        place,
        credits: snap.credits,
        look,
        letterbox,
      });
      setShot(url);
    } catch {
      setNote("Could not build the postcard.");
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    if (!shot) return;
    const ok = await sharePostcard(shot, `SpaceBound · ${place} · ${ship}`);
    if (!ok) {
      downloadPostcard(shot);
      setNote("Sharing is not available here, so the image was downloaded.");
    }
  };

  const save = () => {
    if (!shot) return;
    downloadPostcard(shot);
    setNote("Saved. If nothing appeared, long-press the image to save it.");
  };

  if (shot) {
    return (
      <div className="pointer-events-auto absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-bg/95 p-3 sb-fade-in">
        <img src={shot} alt="SpaceBound postcard" className="max-h-[74vh] w-auto max-w-full border border-line object-contain" />
        {note && <p className="text-center text-xs text-accent">{note}</p>}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button type="button" className="sb-cin-btn" onClick={share}>
            <Share2 className="size-4" /> Share
          </button>
          <button type="button" className="sb-cin-btn" onClick={save}>
            <Download className="size-4" /> Save
          </button>
          <button type="button" className="sb-cin-btn" onClick={() => setShot(null)}>
            <RotateCcw className="size-4" /> Retake
          </button>
          <button type="button" className="sb-cin-btn sb-cin-btn-accent" onClick={() => act((e) => e.cinemaExit())}>
            <X className="size-4" /> Done
          </button>
        </div>
        <p className="max-w-md text-center text-[11px] leading-snug text-muted">
          Long-press the image to save it to your gallery, or use Share.
        </p>
      </div>
    );
  }

  return (
    <div
      className="pointer-events-auto absolute inset-0 z-40 touch-none select-none"
      onPointerDown={orbitStart}
      onPointerMove={orbitMove}
      onPointerUp={orbitEnd}
      onPointerCancel={orbitEnd}
      onWheel={(e) => engineRef.current?.cinemaZoom(e.deltaY)}
    >
      {/* Frame furniture */}
      {letterbox && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-[6.2%] bg-[#04060a]" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[6.2%] bg-[#04060a]" />
        </>
      )}
      <div className="pointer-events-none absolute inset-0 sb-cin-vignette" />
      {flash && <div className="pointer-events-none absolute inset-0 bg-white sb-cin-flash" />}

      {!hideUi && (
        <>
          <div className="pointer-events-none absolute left-4 top-4 flex max-w-[62%] flex-wrap items-center gap-x-2 gap-y-1 sm:left-6 sm:top-5 sm:max-w-none">
            <span className="size-2 animate-pulse rounded-full bg-danger" />
            <span className="font-display text-sm tracking-[0.3em] text-fg/90">{live ? "CINEMA TRAVEL" : "PHOTO"}</span>
            <span className="text-[9px] tracking-widest text-muted sm:text-[10px]">
              {live
                ? `${place.toUpperCase()} · ${km(snap.destDist)} · ${
                    snap.autopilot ? "AUTOPILOT" : snap.rangeLocked ? "OUT OF RANGE" : "HOLDING"
                  }`
                : "SHUTTER TO SAVE · DRAG TO ORBIT"}
            </span>
          </div>

          <div
            className="absolute right-3 top-3 flex items-center gap-2 sm:right-5 sm:top-4"
            style={{ marginTop: "env(safe-area-inset-top)", marginRight: "env(safe-area-inset-right)" }}
          >
            <button type="button" className="sb-cin-icon" aria-label="Hide controls" onClick={() => setHideUi(true)}>
              <Eye className="size-4" />
            </button>
            <button
              type="button"
              className="sb-cin-icon"
              aria-label={live ? "Take control" : "Exit cinema"}
              onClick={() => act((e) => e.cinemaExit())}
            >
              <X className="size-5" />
            </button>
          </div>

          {/* cinema-v1: travel mode is a clean movie view — photo/save controls live in pause > Save to gallery. */}
          {!live && (
          <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 px-3 pb-3 sm:px-5 sm:pb-4" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
            {note && <p className="text-center text-xs text-accent">{note}</p>}
            <div className="flex items-end justify-between gap-3">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {LOOKS.map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => {
                        haptic.tap();
                        setLook(l.id);
                      }}
                      className={"sb-cin-chip" + (look === l.id ? " sb-cin-chip-on" : "")}
                    >
                      {l.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className="sb-cin-chip" onClick={() => setLetterbox((v) => !v)}>
                    {letterbox ? "Letterbox on" : "Letterbox off"}
                  </button>
                  <button
                    type="button"
                    className={"sb-cin-chip" + (auto ? " sb-cin-chip-on" : "")}
                    onClick={() => {
                      const next = !auto;
                      setAuto(next);
                      engineRef.current?.cinemaAuto(next);
                    }}
                  >
                    Auto orbit
                  </button>
                  <button
                    type="button"
                    className="sb-cin-chip"
                    onClick={() => {
                      haptic.tap();
                      engineRef.current?.cinemaDolly();
                    }}
                  >
                    <Sparkles className="size-3.5" /> Dolly zoom
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="sb-cin-icon"
                  aria-label="Zoom out"
                  onClick={() => engineRef.current?.cinemaZoom(240)}
                >
                  <ZoomOut className="size-4" />
                </button>
                <button
                  type="button"
                  className="sb-cin-shutter"
                  aria-label="Take a shot"
                  disabled={busy}
                  onClick={() => void shoot()}
                >
                  <Camera className="size-6" />
                </button>
                <button
                  type="button"
                  className="sb-cin-icon"
                  aria-label="Zoom in"
                  onClick={() => engineRef.current?.cinemaZoom(-240)}
                >
                  <ZoomIn className="size-4" />
                </button>
              </div>
            </div>
          </div>
          )}
        </>
      )}

      {hideUi && (
        <button
          type="button"
          className="absolute right-3 top-3 sb-cin-icon opacity-40 hover:opacity-100"
          aria-label="Show controls"
          onClick={() => setHideUi(false)}
        >
          <Eye className="size-4" />
        </button>
      )}
    </div>
  );
}
