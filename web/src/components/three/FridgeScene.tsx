"use client";

import { useContext, useEffect, useRef, useState } from "react";
import type * as Three from "three";
import { SpatialReviewContext } from "@/components/ui/SpatialReview";
import { DEMO_PHOTO_URL, loadZones } from "@/lib/api";
import { STATUS_COLORS } from "@/lib/rules";
import { hasUnknownManualDate } from "@/lib/store";
import { ZONES, type FridgeSceneProps, type Item, type Zone, type ZonesConfig } from "@/lib/types";

const PHOTO_HEIGHT = 2;
const SPLAT_TIMEOUT_MS = 15_000;

type SceneUpdates = {
  items: (items: Item[]) => void;
  photo: (url: string | null) => void;
};

type CalibrationActions = {
  flipSplat: () => void;
  saveCamera: () => void;
  copyZones: () => Promise<void>;
};

async function decodePhoto(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

export default function FridgeScene({ items, photoUrl }: FridgeSceneProps) {
  const reviewItem = useContext(SpatialReviewContext);
  const reviewItemRef = useRef(reviewItem);
  const viewportRef = useRef<HTMLDivElement>(null);
  const latestItems = useRef(items);
  const latestPhoto = useRef(photoUrl);
  const sceneUpdates = useRef<SceneUpdates | null>(null);
  const calibrationActions = useRef<CalibrationActions | null>(null);

  const [notice, setNotice] = useState<string | null>("Loading 3D twin…");
  const [selectedZone, setSelectedZone] = useState<Zone | null>(null);
  const [calibrationStatus, setCalibrationStatus] = useState("");
  const [view, setView] = useState<"scan" | "photo" | null>(null);
  const [showingPhoto, setShowingPhoto] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    reviewItemRef.current = reviewItem;
  }, [reviewItem]);

  useEffect(() => {
    latestItems.current = items;
    sceneUpdates.current?.items(items);
  }, [items]);

  useEffect(() => {
    latestPhoto.current = photoUrl;
    sceneUpdates.current?.photo(photoUrl);
  }, [photoUrl]);

  useEffect(() => {
    let disposed = false;
    const cleanup: Array<() => void> = [];

    const initialize = async () => {
      const viewport = viewportRef.current;
      if (!viewport) return;

      const params = new URLSearchParams(window.location.search);
      const forceFlat = view === "photo" || (view === null && params.get("flat") === "1");
      const calibrate = params.get("calibrate") === "1";

      const [THREE, { CSS2DRenderer, CSS2DObject }, config] = await Promise.all([
        import("three"),
        import("three/examples/jsm/renderers/CSS2DRenderer.js"),
        loadZones().catch(() => null),
      ]);
      if (disposed) return;

      const renderer = new THREE.WebGLRenderer({ antialias: true });
      cleanup.push(() => {
        renderer.dispose();
        renderer.forceContextLoss();
        renderer.domElement.remove();
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

      const canvas = renderer.domElement;
      canvas.style.display = "block";

      const scene = new THREE.Scene();
      scene.background = new THREE.Color("#0f172a");
      const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 1000);

      const labelRenderer = new CSS2DRenderer();
      Object.assign(labelRenderer.domElement.style, {
        position: "absolute",
        inset: "0",
        pointerEvents: "none",
      });
      viewport.append(canvas, labelRenderer.domElement);
      cleanup.push(() => labelRenderer.domElement.remove());

      const labels: InstanceType<typeof CSS2DObject>[] = [];
      const anchors = new Map<Zone, Three.Object3D>();
      const scanCleanup: Array<() => void> = [];
      let updateOrbit: (() => void) | null = null;
      let fallbackUrl: string | null = null;
      let photoRequest = 0;
      let photoPlane: {
        mesh: Three.Mesh<Three.PlaneGeometry, Three.MeshBasicMaterial>;
        width: number;
      } | null = null;

      function clearLabels() {
        for (const label of labels) label.removeFromParent();
        labels.length = 0;
      }

      function drawLabels(nextItems: Item[]) {
        clearLabels();
        const zoneCounts = new Map<Zone, number>();

        for (const item of nextItems) {
          const parent = photoPlane?.mesh ?? anchors.get(item.zone);
          if (!parent) continue;

          const element = document.createElement("div");
          const pill = document.createElement(reviewItemRef.current ? "button" : "span");
          if (pill instanceof HTMLButtonElement) {
            pill.type = "button";
            pill.style.pointerEvents = "auto";
            pill.setAttribute("aria-label", "Review shelf for " + item.name);
            pill.title = item.name;
            pill.addEventListener("click", () => reviewItemRef.current?.(item.id));
          }
          pill.className =
            "block max-w-36 truncate rounded-full px-2 py-0.5 text-xs font-semibold leading-[18px] text-white shadow-md";
          if (item.status === "urgent") {
            pill.classList.add("fridgetwin-urgent-pill");
          }
          pill.style.backgroundColor = "#14261f";
          pill.style.borderLeft = "4px solid " + STATUS_COLORS[item.status];
          pill.textContent = item.name + (hasUnknownManualDate(item) ? " · date unknown" : " · " + item.days_left + "d");
          element.append(pill);

          const label = new CSS2DObject(element);
          if (photoPlane && item.id.startsWith("manual-")) continue;
          if (photoPlane) {
            label.position.set(
              (item.center.x - 0.5) * photoPlane.width,
              (0.5 - item.center.y) * PHOTO_HEIGHT,
              0.05,
            );
          } else {
            const index = zoneCounts.get(item.zone) ?? 0;
            zoneCounts.set(item.zone, index + 1);
            label.position.set(0, index * 0.06, 0);
            // Keep a pill's worth of clearance even when the camera zooms out.
            element.style.marginTop = `${-index * 18}px`;
          }

          parent.add(label);
          labels.push(label);
        }
      }

      function disposePhoto() {
        if (!photoPlane) return;
        clearLabels();
        const { mesh } = photoPlane;
        mesh.removeFromParent();
        mesh.material.map?.dispose();
        mesh.material.dispose();
        mesh.geometry.dispose();
        photoPlane = null;
      }

      function disposeScan() {
        updateOrbit = null;
        calibrationActions.current = null;
        clearLabels();
        for (const anchor of anchors.values()) anchor.removeFromParent();
        anchors.clear();
        for (const release of scanCleanup.splice(0).reverse()) release();
      }

      cleanup.push(disposePhoto, disposeScan);

      function fitPhoto() {
        if (!photoPlane) return;
        const halfExtent = Math.max(PHOTO_HEIGHT, photoPlane.width / camera.aspect) / 2;
        const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
        camera.position.set(0, 0, (1.17 * halfExtent) / Math.tan(halfFov));
        camera.lookAt(0, 0, 0);
      }

      async function showPhoto(url: string | null) {
        const backup = fallbackUrl;
        if (backup === null) return;

        const request = ++photoRequest;
        const source = url ?? backup;
        disposePhoto();
        setNotice("Loading fridge photo…");

        const image = await decodePhoto(source).catch(() => {
          if (disposed || request !== photoRequest || source === backup) return null;
          return decodePhoto(backup).catch(() => null);
        });
        if (disposed || request !== photoRequest) return;

        if (!image) {
          setNotice("The fridge photo could not be loaded.");
          return;
        }

        const width = (PHOTO_HEIGHT * image.naturalWidth) / image.naturalHeight;
        const texture = new THREE.Texture(image);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;

        const mesh = new THREE.Mesh(
          new THREE.PlaneGeometry(width, PHOTO_HEIGHT),
          new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }),
        );
        photoPlane = { mesh, width };
        scene.add(mesh);
        fitPhoto();
        drawLabels(latestItems.current);
        setNotice(null);
      }

      function startFlat(backupUrl: string) {
        if (disposed || fallbackUrl !== null) return;
        fallbackUrl = backupUrl;
        setShowingPhoto(true);
        setSelectedZone(null);
        void showPhoto(latestPhoto.current);
      }

      sceneUpdates.current = {
        items: drawLabels,
        photo: (url) => {
          if (fallbackUrl !== null) void showPhoto(url);
        },
      };

      let hasSize = false;
      const resize = () => {
        const width = viewport.clientWidth;
        const height = viewport.clientHeight;
        hasSize = width > 0 && height > 0;
        if (!hasSize) return;

        renderer.setSize(width, height);
        labelRenderer.setSize(width, height);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        fitPhoto();
      };

      const observer = new ResizeObserver(resize);
      observer.observe(viewport);
      cleanup.push(() => observer.disconnect());
      resize();

      const tilt = new THREE.Vector2();
      const onPointerMove = (event: PointerEvent) => {
        if (!photoPlane) return;
        const rect = canvas.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;

        const x = (2 * (event.clientX - rect.left)) / rect.width - 1;
        const y = (2 * (event.clientY - rect.top)) / rect.height - 1;
        tilt.set(
          THREE.MathUtils.clamp(y, -1, 1) * 0.12,
          THREE.MathUtils.clamp(x, -1, 1) * 0.12,
        );
      };
      const resetTilt = () => {
        tilt.set(0, 0);
      };
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerleave", resetTilt);
      canvas.addEventListener("pointercancel", resetTilt);
      cleanup.push(() => {
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerleave", resetTilt);
        canvas.removeEventListener("pointercancel", resetTilt);
      });

      let animationFrame = 0;
      let previousTime: number | undefined;
      const animate = (time: number) => {
        const elapsed = previousTime === undefined ? 1 / 60 : (time - previousTime) / 1000;
        previousTime = time;

        if (hasSize) {
          updateOrbit?.();
          if (photoPlane) {
            const rotation = photoPlane.mesh.rotation;
            const blend = 1 - Math.exp(-12 * Math.min(elapsed, 0.1));
            rotation.x += (tilt.x - rotation.x) * blend;
            rotation.y += (tilt.y - rotation.y) * blend;
          }
          renderer.render(scene, camera);
          labelRenderer.render(scene, camera);
        }

        animationFrame = window.requestAnimationFrame(animate);
      };
      animationFrame = window.requestAnimationFrame(animate);
      cleanup.push(() => window.cancelAnimationFrame(animationFrame));

      async function startScan(cfg: ZonesConfig) {
        const timeout = window.setTimeout(() => startFlat(cfg.photo_url), SPLAT_TIMEOUT_MS);
        cleanup.push(() => window.clearTimeout(timeout));

        try {
          const [{ SparkRenderer, SplatMesh }, { OrbitControls }, transformModule] =
            await Promise.all([
              import("@sparkjsdev/spark"),
              import("three/examples/jsm/controls/OrbitControls.js"),
              calibrate
                ? import("three/examples/jsm/controls/TransformControls.js")
                : Promise.resolve(null),
            ]);
          if (disposed || fallbackUrl !== null) return;

          const splat = new SplatMesh({ url: cfg.splat_url });
          let installed = false;
          try {
            await splat.initialized;
            if (disposed || fallbackUrl !== null) return;

            splat.position.fromArray(cfg.splat_transform.position);
            splat.quaternion.fromArray(cfg.splat_transform.quaternion);
            splat.scale.setScalar(cfg.splat_transform.scale);

            const spark = new SparkRenderer({ renderer });
            scanCleanup.push(() => {
              spark.removeFromParent();
              spark.dispose();
            });

            scanCleanup.push(() => {
              splat.removeFromParent();
              splat.dispose();
            });
            installed = true;
            scene.add(spark, splat);

            const target = new THREE.Vector3().fromArray(cfg.camera.target);
            camera.position.fromArray(cfg.camera.position);
            const initial = new THREE.Spherical().setFromVector3(
              camera.position.clone().sub(target),
            );

            // Connect the gizmo first so it can claim a drag before OrbitControls.
            const transform = transformModule
              ? new transformModule.TransformControls(camera, canvas)
              : null;
            if (transform) {
              const helper = transform.getHelper();
              scene.add(helper);
              scanCleanup.push(() => {
                transform.detach();
                helper.removeFromParent();
                transform.dispose();
              });
            }

            const orbit = new OrbitControls(camera, canvas);
            scanCleanup.push(() => orbit.dispose());
            orbit.target.copy(target);
            orbit.enablePan = false;
            orbit.enableDamping = true;

            const azimuth = THREE.MathUtils.degToRad(cfg.camera.max_azimuth_deg);
            const polar = THREE.MathUtils.degToRad(cfg.camera.max_polar_offset_deg);
            orbit.minAzimuthAngle = initial.theta - azimuth;
            orbit.maxAzimuthAngle = initial.theta + azimuth;
            orbit.minPolarAngle = Math.max(0, initial.phi - polar);
            orbit.maxPolarAngle = Math.min(Math.PI, initial.phi + polar);
            orbit.minDistance = initial.radius * 0.7;
            orbit.maxDistance = initial.radius * 1.3;
            camera.position.fromArray(cfg.camera.position);
            orbit.update();
            updateOrbit = () => {
              if (orbit.enabled) orbit.update();
            };

            const markerGeometry = transform ? new THREE.SphereGeometry(0.022, 12, 8) : null;
            const markerMaterial = transform
              ? new THREE.MeshBasicMaterial({
                  color: "#38bdf8",
                  transparent: true,
                  depthTest: false,
                  depthWrite: false,
                })
              : null;
            scanCleanup.push(() => {
              markerGeometry?.dispose();
              markerMaterial?.dispose();
            });

            for (const zone of ZONES) {
              const anchor =
                markerGeometry && markerMaterial
                  ? new THREE.Mesh(markerGeometry, markerMaterial)
                  : new THREE.Group();
              anchor.position.fromArray(cfg.zones[zone]);
              anchor.renderOrder = 1;
              anchors.set(zone, anchor);
              scene.add(anchor);
            }

            drawLabels(latestItems.current);

            if (transform) {
              transform.setMode("translate");
              transform.setSize(0.6);

              const onDraggingChanged = () => {
                orbit.enabled = !transform.dragging;
              };

              const selectZone = (zone: Zone) => {
                const anchor = anchors.get(zone);
                if (!anchor || transform.dragging) return;
                transform.attach(anchor);
                setSelectedZone(zone);
              };

              const onKeyDown = (event: KeyboardEvent) => {
                if (event.altKey || event.ctrlKey || event.metaKey || !/^[0-9]$/.test(event.key)) {
                  return;
                }
                const focused = event.target;
                if (
                  focused instanceof HTMLElement &&
                  (focused.isContentEditable || focused.matches("input, textarea, select"))
                ) {
                  return;
                }

                const index = event.key === "0" ? 9 : Number(event.key) - 1;
                selectZone(ZONES[index]);
              };

              transform.addEventListener("dragging-changed", onDraggingChanged);
              window.addEventListener("keydown", onKeyDown);
              scanCleanup.push(() => {
                window.removeEventListener("keydown", onKeyDown);
                transform.removeEventListener("dragging-changed", onDraggingChanged);
              });

              calibrationActions.current = {
                flipSplat: () => {
                  cfg.splat_transform.quaternion =
                    Math.abs(splat.quaternion.x) > 0.999 ? [0, 0, 0, 1] : [1, 0, 0, 0];
                  splat.quaternion.fromArray(cfg.splat_transform.quaternion);
                },
                saveCamera: () => {
                  cfg.camera.position = [camera.position.x, camera.position.y, camera.position.z];
                  cfg.camera.target = [orbit.target.x, orbit.target.y, orbit.target.z];
                  setCalibrationStatus("Camera saved for export.");
                },
                copyZones: async () => {
                  for (const [zone, anchor] of anchors) {
                    const { x, y, z } = anchor.position;
                    cfg.zones[zone] = [x, y, z];
                  }

                  const json = JSON.stringify(cfg, null, 2);
                  console.log(json);
                  try {
                    await navigator.clipboard.writeText(json);
                    if (!disposed) setCalibrationStatus("Zones JSON copied.");
                  } catch {
                    if (!disposed) setCalibrationStatus("Zones JSON is available in the console.");
                  }
                },
              };

              selectZone(ZONES[0]);
            }

            setShowingPhoto(false);
            setNotice(null);
          } finally {
            // An in-flight load can settle after fallback or unmount.
            if (!installed) splat.dispose();
          }
        } catch {
          if (!disposed) {
            disposeScan();
            startFlat(cfg.photo_url);
          }
        } finally {
          window.clearTimeout(timeout);
        }
      }

      if (forceFlat || !config) {
        startFlat(config?.photo_url ?? DEMO_PHOTO_URL);
      } else {
        await startScan(config);
      }
    };

    void initialize().catch(() => {
      if (!disposed) {
        setWebglUnavailable(true);
        setNotice(null);
      }
    });

    return () => {
      disposed = true;
      sceneUpdates.current = null;
      for (const release of cleanup.reverse()) release();
    };
  }, [view]);

  const buttonClass = "rounded bg-white/15 px-2 py-1 text-left hover:bg-white/25";

  return (
    <div className="relative isolate h-full w-full touch-none overflow-hidden rounded-2xl bg-slate-900">
      <div ref={viewportRef} className="absolute inset-0 touch-none" />

      {webglUnavailable && (
        <div className="absolute inset-0 grid place-items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photoUrl ?? DEMO_PHOTO_URL} alt="Fridge photo fallback" className="h-full w-full object-contain" />
          <p className="absolute left-2 top-2 rounded bg-slate-950/85 px-2 py-1 text-sm text-white">3D unavailable · showing photo</p>
        </div>
      )}

      {!notice && !webglUnavailable && !selectedZone && (
        <button type="button" className="absolute right-2 top-2 z-20 rounded-lg bg-slate-950/90 px-3 py-2 text-sm font-semibold text-white"
          onClick={() => {
            setNotice(showingPhoto ? "Loading 3D twin…" : "Loading fridge photo…");
            setView(showingPhoto ? "scan" : "photo");
          }}>
          {showingPhoto ? "View 3D scan" : "View fridge photo"}
        </button>
      )}

      {notice && (
        <div
          role="status"
          className="pointer-events-none absolute inset-0 z-10 grid place-items-center px-4 text-center text-sm text-white"
        >
          {notice}
        </div>
      )}

      {!notice && items.length > 0 && (
        <p className="pointer-events-none absolute inset-x-2 bottom-2 z-10 mx-auto w-fit rounded bg-slate-950/85 px-2 py-1 text-center text-xs text-white">
          Estimated freshness — always check before eating.
        </p>
      )}

      {selectedZone && (
        <div className="pointer-events-auto absolute top-2 left-2 z-20 grid gap-1 rounded-lg bg-slate-950/90 p-2 text-xs text-white">
          <p className="font-semibold capitalize">{selectedZone.replace(/_/g, " ")}</p>
          <p className="text-slate-300">Press 1–9 or 0 to select a zone.</p>
          <button
            type="button"
            className={buttonClass}
            onClick={() => calibrationActions.current?.flipSplat()}
          >
            Flip splat
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() => calibrationActions.current?.saveCamera()}
          >
            Use current camera
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() => void calibrationActions.current?.copyZones()}
          >
            Copy zones JSON
          </button>
          {calibrationStatus && <p role="status">{calibrationStatus}</p>}
        </div>
      )}

      <style>{`
        @keyframes fridgetwin-urgent-pulse {
          0%, 100% { box-shadow: 0 1px 4px rgb(0 0 0 / 45%); }
          50% { box-shadow: 0 0 0 3px rgb(239 68 68 / 30%); }
        }
        @media (prefers-reduced-motion: no-preference) {
          .fridgetwin-urgent-pill {
            animation: fridgetwin-urgent-pulse 1.8s ease-in-out infinite;
          }
        }
      `}</style>
    </div>
  );
}
