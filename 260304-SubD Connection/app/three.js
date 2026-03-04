// UCL, Bartlett, RC5
import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

import { OutlinePass } from "three/addons/postprocessing/OutlinePass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { FXAAShader } from "three/addons/shaders/FXAAShader.js";

import { createControls } from "./controls.js";
import { createWarpClient } from "../warp/warpClient.js";
import { initParamsUi } from "../sender/paramsUi.js";

if (window.lucide && window.lucide.createIcons) {
  window.lucide.createIcons();
}

function createGradientBackground(topHex, bottomHex) {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  const grd = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grd.addColorStop(0, topHex);
  grd.addColorStop(1, bottomHex);

  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function setStatus(state) {
  const statusText = document.getElementById("statusText");
  const dot = document.getElementById("connectionDot");

  if (statusText) statusText.textContent = state;
  if (dot) {
    dot.classList.remove("connected", "connecting", "disconnected");
    dot.classList.add(state);
  }
}

const loadingSpinner = document.getElementById("loadingSpinner");

function setLoadingProgress(p) {
  if (!loadingSpinner) return;
  const pct = Math.round(Math.max(0, Math.min(1, Number(p) || 0)) * 100);
  loadingSpinner.style.setProperty("--p", String(pct));
  loadingSpinner.setAttribute("data-pct", String(pct));
}

function setLoadingVisible(v) {
  if (!loadingSpinner) return;
  loadingSpinner.style.opacity = v ? "1" : "0.45";
}

// Scene
const scene = new THREE.Scene();
const BG_TOP = "#050816";
const BG_BOTTOM = "#0b1633";
scene.background = createGradientBackground(BG_TOP, BG_BOTTOM);
// Cyber atmosphere: subtle fog (avoid model disappearing when zooming out)
scene.fog = new THREE.Fog(new THREE.Color("#050816"), 60, 2000);

// Camera
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 5000);
camera.position.set(0, 3.6, 10);

// Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.25;
renderer.physicallyCorrectLights = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// Lights (cyber studio rig)
const hemi = new THREE.HemisphereLight(0x0b1633, 0x050816, 0.18);
hemi.position.set(0, 50, 0);
scene.add(hemi);

// Cool key light (top-right)
const key = new THREE.DirectionalLight(0xdff6ff, 3.2);
key.position.set(10, 16, 8);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.near = 0.1;
key.shadow.camera.far = 240;
key.shadow.camera.left = -30;
key.shadow.camera.right = 30;
key.shadow.camera.top = 30;
key.shadow.camera.bottom = -30;
key.shadow.bias = -0.00015;
key.shadow.normalBias = 0.02;
scene.add(key);

// Soft fill (front-left)
const fill = new THREE.DirectionalLight(0x9bdcff, 0.7);
fill.position.set(-12, 10, 10);
scene.add(fill);

// Neon rim (back)
const rim = new THREE.DirectionalLight(0xff3fd1, 1.1);
rim.position.set(-6, 14, -14);
scene.add(rim);

// Neon accents
const neonCyan = new THREE.PointLight(0x00e5ff, 35, 60, 2);
neonCyan.position.set(0, 6, 12);
scene.add(neonCyan);

const neonMagenta = new THREE.PointLight(0xff00d6, 22, 55, 2);
neonMagenta.position.set(-10, 5, -6);
scene.add(neonMagenta);

// Studio floor (matte)
const floorGeo = new THREE.PlaneGeometry(200, 200);
const floorMat = new THREE.MeshStandardMaterial({
  color: 0x05070f,
  roughness: 0.6,
  metalness: 0.25,
});
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.01;
floor.receiveShadow = true;
scene.add(floor);

// Postprocessing
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

// Outline (keep, but slightly more subtle)
const outlinePass = new OutlinePass(new THREE.Vector2(window.innerWidth, window.innerHeight), scene, camera);
outlinePass.edgeStrength = 3;
outlinePass.edgeThickness = 2;
outlinePass.edgeGlow = 0;
outlinePass.pulsePeriod = 0;
outlinePass.visibleEdgeColor.set(0x00e5ff);
outlinePass.hiddenEdgeColor.set(0x00e5ff);
composer.addPass(outlinePass);

// FXAA
const fxaaPass = new ShaderPass(FXAAShader);
fxaaPass.material.uniforms["resolution"].value.set(
  1 / (window.innerWidth * (renderer.getPixelRatio ? renderer.getPixelRatio() : 1)),
  1 / (window.innerHeight * (renderer.getPixelRatio ? renderer.getPixelRatio() : 1))
);
composer.addPass(fxaaPass);

// GTAO (contact shadow)
const gtaoPass = new GTAOPass(scene, camera, window.innerWidth, window.innerHeight);
gtaoPass.enabled = true;
if (gtaoPass.params) {
  gtaoPass.params.intensity = 0.95;
  gtaoPass.params.radius = 0.4;
  gtaoPass.params.thickness = 1.0;
  gtaoPass.params.distanceFallOff = 1.0;
}
composer.addPass(gtaoPass);

// Bloom (very subtle)
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.38, // strength
  0.4, // radius
  0.9 // threshold
);
composer.addPass(bloomPass);

composer.addPass(new OutputPass());

// Environment map (studio HDR)
const loader = new HDRLoader();
const envMap = await loader.loadAsync(
  "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/studio_small_09_1k.hdr"
);
envMap.mapping = THREE.EquirectangularReflectionMapping;
scene.environment = envMap;

// Controls
const controls = createControls({
  camera,
  renderer,
  scene,
  ui: {
    btnMove: document.getElementById("btnMove"),
    btnRotate: document.getElementById("btnRotate"),
    btnScale: document.getElementById("btnScale"),
    selectedName: document.getElementById("selectedName"),
  },
  onSelect: (obj) => {
    if (!obj) { outlinePass.selectedObjects = []; return; }
    // If the selectable is a Group (Model), outline its mesh children
    if (obj.isGroup && obj.children?.length) {
      outlinePass.selectedObjects = obj.children.filter((c) => c && c.isMesh);
    } else {
      outlinePass.selectedObjects = [obj];
    }
  },
});
// Orbit limits (avoid clipping / disappearing when zooming)
if (controls?.orbit) {
  controls.orbit.minDistance = 0.2;
  controls.orbit.maxDistance = 2000;
}


// Warp
const URL_MAIN = "wss://relay.curvf.com/ws";

let modelRoot = new THREE.Group();
modelRoot.name = "Model";
scene.add(modelRoot);

// Material (ceramic / product-shot)
const sharedMaterial = new THREE.MeshPhysicalMaterial({
  // Use vertex colors coming from Grasshopper/Warp (MeshSender must send ColorsAsFloat32)
  vertexColors: true,

  // IMPORTANT: keep base material color white so it does NOT tint GH colors
  color: 0xffffff,

  // Keep it "cyber" via lighting + environment, not by forcing color here
  roughness: 0.28,
  metalness: 0.08,
  clearcoat: 0.7,
  clearcoatRoughness: 0.18,
  envMapIntensity: 1.1,
  side: THREE.DoubleSide,
});

function clearWarpGeometries() {
  controls.detach?.();
  controls.clearPickables?.();
  // Make the whole model selectable (gumball controls the entire set)
  controls.addPickable?.(modelRoot);

  for (let i = modelRoot.children.length - 1; i >= 0; i--) {
    const child = modelRoot.children[i];
    modelRoot.remove(child);
    if (child.geometry) child.geometry.dispose();
  }
}

// Reduce flicker: reuse meshes if mesh count stays the same
function setWarpGeometries(geometries) {
  const sameCount = modelRoot.children.length === geometries.length;

  if (!sameCount) {
    clearWarpGeometries();

    for (let i = 0; i < geometries.length; i++) {
      const mesh = new THREE.Mesh(geometries[i], sharedMaterial);
      mesh.name = `Warp Mesh ${i}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      modelRoot.add(mesh);
    }
    return;
  }

  for (let i = 0; i < geometries.length; i++) {
    const child = modelRoot.children[i];
    if (!child) continue;

    if (child.geometry) child.geometry.dispose();
    child.geometry = geometries[i];
    child.geometry.computeBoundingSphere();
    child.geometry.computeBoundingBox();
  }
}

let warpClientInstance = null;
let paramsUiHandle = null;

const initialRoom = new URLSearchParams(window.location.search).get("room") || "warp_test_local_001";

// Dummy params UI (safe before connection)
paramsUiHandle = initParamsUi({
  warp: { sendParams: () => false },
  throttle: 80,
  sendAll: true,
  mappings: [
    { sliderId: "sRot", valueId: "vRot", key: "rotation" },
    { sliderId: "sScale", valueId: "vScale", key: "scale" },
  ],
});

function initWarp(roomKey) {
  // Visual status
  setStatus("connecting");
  setLoadingVisible(true);
  setLoadingProgress(0);

  if (warpClientInstance) {
    try {
      warpClientInstance.close();
    } catch {
      // ignore
    }
    warpClientInstance = null;
  }

  warpClientInstance = createWarpClient({
    relayBase: URL_MAIN,
    room: roomKey,

    onStatus: (state) => {
      if (state === "connected") {
        setStatus("connected");
        setLoadingVisible(true);
        setLoadingProgress(0);
        setTimeout(() => paramsUiHandle?.pushAll?.(), 0);
        return;
      }

      if (state === "connecting") {
        setStatus("connecting");
        setLoadingVisible(true);
        setLoadingProgress(0);
        return;
      }

      // disconnected / error / bad_json / bad_binary / etc
      setStatus("disconnected");
      setLoadingVisible(false);
    },

    onProgress: (p, meta) => {
      if (meta?.state === "idle") {
        setLoadingVisible(false);
        return;
      }

      setLoadingVisible(true);
      if (meta?.state === "begin") setLoadingProgress(0);
      else if (meta?.state === "downloading") setLoadingProgress(p);
      else if (meta?.state === "parsing") setLoadingProgress(0.95);
      else if (meta?.state === "decompressing") setLoadingProgress(0.96);
      else if (meta?.state === "done") {
        setLoadingProgress(1);
        setTimeout(() => setLoadingVisible(false), 250);
      }
    },

    onMesh: (payload) => {
      const geometries = payload?.geometries || [];
      setWarpGeometries(geometries);
      // Auto-select the whole model so the gumball appears immediately
      if (controls?.transform && modelRoot?.children?.length) {
        controls.transform.attach(modelRoot);
        outlinePass.selectedObjects = modelRoot.children.filter((c) => c && c.isMesh);
        const sel = document.getElementById("selectedName");
        if (sel) sel.textContent = modelRoot.name;
      }
      setLoadingProgress(1);
      setTimeout(() => setLoadingVisible(false), 250);
    },
  });

  // Live params sender
  paramsUiHandle = initParamsUi({
    warp: {
      sendParams: (p) => (warpClientInstance ? warpClientInstance.sendParams(p) : false),
    },
    throttle: 80,
    sendAll: true,
    mappings: [
      { sliderId: "sRot", valueId: "vRot", key: "rotation" },
      { sliderId: "sScale", valueId: "vScale", key: "scale" },
    ],
  });
}

// Start
initWarp(initialRoom);

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  composer.render();
}
animate();

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);

  composer.setSize(window.innerWidth, window.innerHeight);
  outlinePass.setSize(window.innerWidth, window.innerHeight);

  fxaaPass.material.uniforms["resolution"].value.set(
    1 / (window.innerWidth * (renderer.getPixelRatio ? renderer.getPixelRatio() : 1)),
    1 / (window.innerHeight * (renderer.getPixelRatio ? renderer.getPixelRatio() : 1))
  );

  if (gtaoPass && gtaoPass.setSize) gtaoPass.setSize(window.innerWidth, window.innerHeight);
  bloomPass.setSize(window.innerWidth, window.innerHeight);
});
