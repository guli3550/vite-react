import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { X, RotateCcw, LoaderCircle, AlertTriangle, Sparkles } from "lucide-react";
import "./GuliAiModelViewer.css";

type ModelId = 1 | 2;

interface GuliAiModelViewerProps {
  model: ModelId;
  onClose: () => void;
}

const MODEL_URLS: Record<ModelId, string> = {
  1: "/models/gulii_ai_1.glb",
  2: "/models/Gulii_ai_2.glb",
};

export const GuliAiModelViewer: React.FC<GuliAiModelViewerProps> = ({ model, onClose }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let frameId = 0;
    let mixer: THREE.AnimationMixer | null = null;
    let modelRoot: THREE.Object3D | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;
    const clock = new THREE.Clock();

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 1000);
    camera.position.set(0, 0.15, 4.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" });
    } catch {
      setLoadState("error");
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.className = "guliAiCanvas";
    host.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x5b5268, 2.0));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
    keyLight.position.set(3, 5, 5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffd8e6, 1.1);
    fillLight.position.set(-4, 1, -3);
    scene.add(fillLight);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 1.2;
    controls.maxDistance = 9;
    controls.autoRotate = false;
    controls.target.set(0, 0, 0);

    const resize = () => {
      if (!host || disposed) return;
      const width = Math.max(host.clientWidth, 1);
      const height = Math.max(host.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    resize();
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(host);
    } else {
      window.addEventListener("resize", resize);
    }

    const disposeMaterial = (material: THREE.Material) => {
      const values = material as unknown as Record<string, unknown>;
      Object.values(values).forEach((value) => {
        if (value && typeof value === "object" && (value as THREE.Texture).isTexture) {
          (value as THREE.Texture).dispose();
        }
      });
      material.dispose();
    };

    const loader = new GLTFLoader();
    loader.load(
      MODEL_URLS[model],
      (gltf) => {
        if (disposed) {
          gltf.scene.traverse((object) => {
            const mesh = object as THREE.Mesh;
            if (mesh.geometry) mesh.geometry.dispose();
            if (mesh.material) {
              const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              materials.forEach(disposeMaterial);
            }
          });
          return;
        }

        modelRoot = gltf.scene;
        const bounds = new THREE.Box3().setFromObject(modelRoot);
        const size = bounds.getSize(new THREE.Vector3());
        const center = bounds.getCenter(new THREE.Vector3());
        const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
        const fitScale = 2.35 / maxDimension;

        modelRoot.scale.setScalar(fitScale);
        modelRoot.position.set(-center.x * fitScale, -center.y * fitScale, -center.z * fitScale);
        scene.add(modelRoot);

        const fittedSize = size.multiplyScalar(fitScale);
        const fittedMax = Math.max(fittedSize.x, fittedSize.y, fittedSize.z, 1);
        const distance = (fittedMax / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))) * 1.45;
        camera.position.set(0, fittedMax * 0.08, Math.max(distance, 2.8));
        camera.near = Math.max(0.01, distance / 100);
        camera.far = Math.max(100, distance * 100);
        camera.updateProjectionMatrix();
        controls?.target.set(0, 0, 0);
        controls?.update();

        if (gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(modelRoot);
          gltf.animations.forEach((clip) => mixer?.clipAction(clip).reset().play());
        }
        setLoadState("ready");
      },
      undefined,
      () => {
        if (!disposed) setLoadState("error");
      }
    );

    const animate = () => {
      if (disposed) return;
      frameId = window.requestAnimationFrame(animate);
      const delta = Math.min(clock.getDelta(), 0.05);
      mixer?.update(delta);
      controls?.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", resize);
      controls?.dispose();
      mixer?.stopAllAction();
      scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (mesh.material) {
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          materials.forEach(disposeMaterial);
        }
      });
      renderer.dispose();
      renderer.forceContextLoss();
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
    };
  }, [model, attempt]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="guliAiViewer" role="dialog" aria-modal="true" aria-label={model === 1 ? "Guli AI" : "Gulii AI 2"}>
      <header className="guliAiViewerHeader">
        <div className="guliAiViewerBrand">
          <span className="guliAiViewerIcon"><Sparkles size={19} /></span>
          <div>
            <strong>{model === 1 ? "Guli AI" : "Gulii AI 2"}</strong>
            <small>3D AI assistant</small>
          </div>
        </div>
        <button type="button" className="guliAiViewerClose" onClick={onClose} aria-label="Yopish">
          <X size={22} />
        </button>
      </header>
      <div className="guliAiViewerStage">
        <div className="guliAiViewerCanvasHost" ref={hostRef} />
        {loadState === "loading" && (
          <div className="guliAiViewerStatus">
            <LoaderCircle className="guliAiSpinner" size={30} />
            <span>3D model yuklanmoqda…</span>
          </div>
        )}
        {loadState === "error" && (
          <div className="guliAiViewerStatus guliAiViewerError">
            <AlertTriangle size={30} />
            <strong>Modelni yuklab bo‘lmadi</strong>
            <span>Internet aloqasini tekshiring va qayta urinib ko‘ring.</span>
            <button type="button" onClick={() => { setLoadState("loading"); setAttempt((value) => value + 1); }}><RotateCcw size={15} /> Qayta yuklash</button>
          </div>
        )}
        {loadState === "ready" && (
          <div className="guliAiViewerHint">Modelni barmoq bilan aylantiring va yaqinlashtiring</div>
        )}
      </div>
    </div>,
    document.body
  );
};

export default GuliAiModelViewer;
