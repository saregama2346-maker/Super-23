import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

interface AuraChronicleSceneProps {
  exiting?: boolean;
  surging?: boolean;
  variant?: 'intro' | 'hero';
  className?: string;
}

const _obj = new THREE.Object3D();
const _color = new THREE.Color();

function createRadialAuraTexture(
  innerHex: string,
  midHex: string,
  outerHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
    grad.addColorStop(0, innerHex);
    grad.addColorStop(0.35, midHex);
    grad.addColorStop(0.7, outerHex);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRuneGridTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#07070A';
    ctx.fillRect(0, 0, 512, 512);

    ctx.strokeStyle = 'rgba(255, 46, 99, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.beginPath();
    ctx.arc(256, 256, 170, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(256, 256, 220, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  return tex;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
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

export const AuraChronicleScene: React.FC<AuraChronicleSceneProps> = ({
  exiting = false,
  surging = false,
  variant = 'intro',
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const exitingRef = useRef(exiting);
  const surgingRef = useRef(surging);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    exitingRef.current = exiting;
  }, [exiting]);

  useEffect(() => {
    surgingRef.current = surging;
  }, [surging]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      setWebglFailed(true);
      return;
    }

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: true,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    renderer.shadowMap.enabled = false;

    const initWidth = container.clientWidth || window.innerWidth;
    const initHeight = container.clientHeight || window.innerHeight;
    renderer.setSize(initWidth, initHeight);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => {
      setWebglFailed(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x07070a);
    scene.fog = new THREE.FogExp2(0x07070a, 0.068);

    const camera = new THREE.PerspectiveCamera(
      44,
      initWidth / Math.max(1, initHeight),
      0.1,
      80,
    );
    camera.position.set(0, variant === 'hero' ? 0.55 : 0.75, variant === 'hero' ? 7.2 : 6.4);
    camera.lookAt(0, 0.15, 0);

    // Studio reflection environment for metals & crystal
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Three-point warm crimson/gold key + cool cyan hemisphere fill + back rim
    const hemiLight = new THREE.HemisphereLight(0x22d3ee, 0x1a0b12, 0.85);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1e6, 2.3);
    keyLight.position.set(4.5, 6.2, 5.5);
    scene.add(keyLight);

    const crimsonPoint = new THREE.PointLight(0xff2e63, 7.5, 18, 1.8);
    crimsonPoint.position.set(-2.6, 1.4, 2.8);
    scene.add(crimsonPoint);

    const cyanRim = new THREE.PointLight(0x22d3ee, 6.5, 18, 1.8);
    cyanRim.position.set(2.8, 1.8, -2.5);
    scene.add(cyanRim);

    const violetUnder = new THREE.PointLight(0xa855f7, 4.5, 14, 1.8);
    violetUnder.position.set(0, -1.9, 1.2);
    scene.add(violetUnder);

    // Disposable tracking lists
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      textures.push(t);
      return t;
    };

    // Grounded Sanctum Horizon Floor + Soft Radial Aura Pool
    const gridTex = trackTex(createRuneGridTexture());
    gridTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const floorGeo = trackGeo(new THREE.PlaneGeometry(46, 46));
    const floorMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: gridTex,
        roughness: 0.72,
        metalness: 0.35,
      }),
    );
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = -2.25;
    scene.add(floorMesh);

    const poolTex = trackTex(
      createRadialAuraTexture(
        'rgba(255, 46, 99, 0.75)',
        'rgba(168, 85, 247, 0.32)',
        'rgba(34, 211, 238, 0.14)',
      ),
    );
    const poolGeo = trackGeo(new THREE.PlaneGeometry(6.8, 6.8));
    const poolMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const poolMesh = new THREE.Mesh(poolGeo, poolMat);
    poolMesh.rotation.x = -Math.PI / 2;
    poolMesh.position.y = -2.22;
    scene.add(poolMesh);

    // ------------------------------------------------------------------
    // Composite 10+ Part Hero Assembly: The Sovereign Memory Tome
    // ------------------------------------------------------------------
    const tomeGroup = new THREE.Group();
    tomeGroup.position.set(0, variant === 'hero' ? 0.3 : 0.48, 0);
    scene.add(tomeGroup);

    const basaltMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x111118,
        roughness: 0.76,
        metalness: 0.28,
      }),
    );
    const crimsonGoldMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        metalness: 0.94,
        roughness: 0.18,
        anisotropy: 0.8,
        clearcoat: 0.9,
      }),
    );
    const crimsonMetalMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xe11d48,
        emissive: 0x881337,
        emissiveIntensity: 0.45,
        metalness: 0.88,
        roughness: 0.22,
        clearcoat: 1.0,
      }),
    );
    const parchmentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe7e1d3,
        roughness: 0.9,
        metalness: 0.04,
      }),
    );
    const crystalMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x22d3ee,
        emissive: 0x0891b2,
        emissiveIntensity: 0.75,
        metalness: 0.1,
        roughness: 0.08,
        transmission: isSoftwareGl ? 0 : 0.9,
        transparent: true,
        opacity: isSoftwareGl ? 0.72 : 1,
        ior: 1.72,
        thickness: 0.9,
        clearcoat: 1.0,
      }),
    );
    const coreEmberMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2e63,
      }),
    );

    // Beveled front cover board
    const coverShape = new THREE.Shape();
    coverShape.moveTo(-0.78, -1.08);
    coverShape.lineTo(0.78, -1.08);
    coverShape.lineTo(0.78, 1.08);
    coverShape.lineTo(-0.78, 1.08);
    coverShape.closePath();

    const boardGeo = trackGeo(
      new THREE.ExtrudeGeometry(coverShape, {
        depth: 0.07,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.028,
        bevelSegments: 3,
      }),
    );
    boardGeo.center();

    const frontBoard = new THREE.Mesh(boardGeo, basaltMat);
    frontBoard.position.z = 0.22;
    tomeGroup.add(frontBoard);

    const backBoard = new THREE.Mesh(boardGeo, basaltMat);
    backBoard.position.z = -0.22;
    tomeGroup.add(backBoard);

    // Inner parchment page block
    const pagesGeo = trackGeo(new THREE.BoxGeometry(1.48, 2.06, 0.34));
    const pagesMesh = new THREE.Mesh(pagesGeo, parchmentMat);
    pagesMesh.position.set(0.03, 0, 0);
    tomeGroup.add(pagesMesh);

    // Spine shield bridge & metallic spine ribs
    const spineGeo = trackGeo(
      new THREE.CylinderGeometry(0.28, 0.28, 2.2, 20, 1, false, Math.PI * 0.5, Math.PI),
    );
    const spineMesh = new THREE.Mesh(spineGeo, basaltMat);
    spineMesh.position.set(-0.77, 0, 0);
    tomeGroup.add(spineMesh);

    const ribGeo = trackGeo(new THREE.TorusGeometry(0.29, 0.026, 10, 24, Math.PI));
    for (const yPos of [-0.72, -0.24, 0.24, 0.72]) {
      const rib = new THREE.Mesh(ribGeo, crimsonGoldMat);
      rib.rotation.x = Math.PI / 2;
      rib.rotation.z = Math.PI / 2;
      rib.position.set(-0.77, yPos, 0);
      tomeGroup.add(rib);
    }

    // Four metallic corner brackets on front cover
    const cornerGeo = trackGeo(new THREE.BoxGeometry(0.22, 0.22, 0.08));
    for (const [cx, cy] of [
      [-0.69, 0.99],
      [0.69, 0.99],
      [-0.69, -0.99],
      [0.69, -0.99],
    ]) {
      const corner = new THREE.Mesh(cornerGeo, crimsonGoldMat);
      corner.position.set(cx, cy, 0.25);
      tomeGroup.add(corner);
    }

    // Recessed Ocular Mnemosyne Frame + Glowing Crystal Core + Vertical Dagger Blade
    const sealOuterRingGeo = trackGeo(new THREE.TorusGeometry(0.42, 0.028, 12, 48));
    const sealOuterRing = new THREE.Mesh(sealOuterRingGeo, crimsonMetalMat);
    sealOuterRing.position.z = 0.29;
    tomeGroup.add(sealOuterRing);

    const crystalCoreGeo = trackGeo(new THREE.OctahedronGeometry(0.26, 0));
    const crystalCore = new THREE.Mesh(crystalCoreGeo, crystalMat);
    crystalCore.scale.set(0.85, 1.32, 0.45);
    crystalCore.position.z = 0.31;
    tomeGroup.add(crystalCore);

    const innerPrismGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    const innerPrism = new THREE.Mesh(innerPrismGeo, coreEmberMat);
    innerPrism.position.z = 0.32;
    tomeGroup.add(innerPrism);

    const daggerGeo = trackGeo(new THREE.ConeGeometry(0.045, 1.56, 4));
    const daggerTop = new THREE.Mesh(daggerGeo, crimsonGoldMat);
    daggerTop.position.set(0, 0.16, 0.32);
    tomeGroup.add(daggerTop);

    // ------------------------------------------------------------------
    // Gyroscopic Aura Rings & Orbiting Rune Segments
    // ------------------------------------------------------------------
    const ringsGroup = new THREE.Group();
    tomeGroup.add(ringsGroup);

    const ring1Mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xff2e63,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ring2Mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ring3Mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
      }),
    );

    const ring1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.05, 0.018, 12, 96)), ring1Mat);
    ring1.rotation.set(Math.PI * 0.36, Math.PI * 0.12, 0);
    ringsGroup.add(ring1);

    const ring2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.48, 0.015, 12, 96)), ring2Mat);
    ring2.rotation.set(-Math.PI * 0.28, Math.PI * 0.42, 0.35);
    ringsGroup.add(ring2);

    const ring3 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.92, 0.012, 10, 96)), ring3Mat);
    ring3.rotation.set(Math.PI * 0.48, -Math.PI * 0.18, 0.6);
    ringsGroup.add(ring3);

    // ------------------------------------------------------------------
    // Instanced Orbiting Crystalline Memory Shards
    // ------------------------------------------------------------------
    const SHARD_COUNT = 36;
    const shardGeo = trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    const shardMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x22101a,
        emissiveIntensity: 0.5,
        roughness: 0.22,
        metalness: 0.78,
      }),
    );
    const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, SHARD_COUNT);
    shardMesh.frustumCulled = false;
    tomeGroup.add(shardMesh);

    const shardOrbits = Array.from({ length: SHARD_COUNT }, (_, i) => {
      const palette = [0xff2e63, 0x22d3ee, 0xa855f7, 0xf59e0b];
      _color.setHex(palette[i % palette.length]);
      shardMesh.setColorAt(i, _color);
      return {
        radius: 1.7 + (i % 6) * 0.34,
        angle: (i / SHARD_COUNT) * Math.PI * 2,
        speed: (0.28 + (i % 5) * 0.09) * (i % 2 === 0 ? 1 : -1),
        yAmp: 0.45 + (i % 4) * 0.28,
        yOffset: ((i % 7) - 3) * 0.26,
        scale: 0.65 + (i % 5) * 0.18,
        tilt: (i % 9) * 0.35,
      };
    });
    if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true;

    // ------------------------------------------------------------------
    // Rising Aura Embers Particle Field
    // ------------------------------------------------------------------
    const EMBER_COUNT = 220;
    const emberPositions = new Float32Array(EMBER_COUNT * 3);
    const emberColors = new Float32Array(EMBER_COUNT * 3);
    const emberSpeeds = new Float32Array(EMBER_COUNT);
    const emberPalette = [
      new THREE.Color(0xff2e63),
      new THREE.Color(0x22d3ee),
      new THREE.Color(0xa855f7),
      new THREE.Color(0xfde047),
    ];

    for (let i = 0; i < EMBER_COUNT; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 0.8 + Math.random() * 5.8;
      emberPositions[i * 3] = Math.cos(angle) * dist;
      emberPositions[i * 3 + 1] = -2.2 + Math.random() * 6.5;
      emberPositions[i * 3 + 2] = Math.sin(angle) * dist;
      emberSpeeds[i] = 0.45 + Math.random() * 1.15;
      const col = emberPalette[i % emberPalette.length];
      emberColors[i * 3] = col.r;
      emberColors[i * 3 + 1] = col.g;
      emberColors[i * 3 + 2] = col.b;
    }

    const emberGeo = trackGeo(new THREE.BufferGeometry());
    emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
    emberGeo.setAttribute('color', new THREE.BufferAttribute(emberColors, 3));

    const sparkTex = trackTex(
      createRadialAuraTexture(
        'rgba(255,255,255,1)',
        'rgba(255,255,255,0.65)',
        'rgba(255,255,255,0)',
      ),
    );
    const emberMat = trackMat(
      new THREE.PointsMaterial({
        size: 0.14,
        map: sparkTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const embers = new THREE.Points(emberGeo, emberMat);
    scene.add(embers);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer parallax state (exponentially damped in render loop)
    let pointerX = 0;
    let pointerY = 0;
    let smoothPtrX = 0;
    let smoothPtrY = 0;
    let camZ = variant === 'hero' ? 7.2 : 6.4;
    let auraPower = 1.0;

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointerY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let lastFrameMs = performance.now();
    let elapsed = 0;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const nowMs = performance.now();
      const delta = Math.min(Math.max(0.001, (nowMs - lastFrameMs) / 1000), 0.08);
      lastFrameMs = nowMs;
      elapsed += delta;

      const targetPower = surgingRef.current ? 2.8 : 1.0;
      auraPower = THREE.MathUtils.damp(auraPower, targetPower, 5, delta);

      smoothPtrX = THREE.MathUtils.damp(smoothPtrX, pointerX, 4.5, delta);
      smoothPtrY = THREE.MathUtils.damp(smoothPtrY, pointerY, 4.5, delta);

      const targetCamZ = exitingRef.current
        ? 1.25
        : variant === 'hero'
          ? 7.2
          : 6.4 - (auraPower - 1) * 0.4;
      camZ = THREE.MathUtils.damp(camZ, targetCamZ, exitingRef.current ? 4.2 : 3.2, delta);

      camera.position.x = smoothPtrX * 0.85;
      camera.position.y = (variant === 'hero' ? 0.55 : 0.75) - smoothPtrY * 0.45;
      camera.position.z = camZ;
      camera.lookAt(0, variant === 'hero' ? 0.25 : 0.4, 0);

      // Levitation & proud sovereign turn of the Tome
      const baseY = variant === 'hero' ? 0.3 : 0.48;
      tomeGroup.position.y = baseY + Math.sin(elapsed * 1.45) * 0.14;
      tomeGroup.rotation.y =
        Math.sin(elapsed * 0.52) * 0.42 + smoothPtrX * 0.38;
      tomeGroup.rotation.x =
        0.14 + Math.cos(elapsed * 0.65) * 0.06 + smoothPtrY * 0.22;

      innerPrism.rotation.y += delta * 2.2 * auraPower;
      innerPrism.rotation.z += delta * 1.5 * auraPower;
      crystalCore.rotation.y -= delta * 0.7 * auraPower;

      // Gyroscope rings
      ring1.rotation.z += delta * 0.55 * auraPower;
      ring1.rotation.x += delta * 0.22 * auraPower;
      ring2.rotation.z -= delta * 0.48 * auraPower;
      ring2.rotation.y += delta * 0.32 * auraPower;
      ring3.rotation.x -= delta * 0.38 * auraPower;
      ring3.rotation.y -= delta * 0.26 * auraPower;

      // Dynamic aura lights
      crimsonPoint.intensity = 7.0 + Math.sin(elapsed * 3.1) * 2.0 * auraPower;
      cyanRim.intensity = 6.0 + Math.cos(elapsed * 2.7) * 1.8 * auraPower;

      // Orbiting memory crystal shards
      for (let i = 0; i < SHARD_COUNT; i++) {
        const s = shardOrbits[i];
        const a = s.angle + elapsed * s.speed * auraPower;
        const px = Math.cos(a) * s.radius;
        const pz = Math.sin(a) * s.radius;
        const py = s.yOffset + Math.sin(elapsed * 1.3 + i) * 0.22 * s.yAmp;
        _obj.position.set(px, py, pz);
        _obj.rotation.set(elapsed * 0.9 + s.tilt, a + elapsed, s.tilt);
        _obj.scale.setScalar(s.scale * (0.88 + auraPower * 0.14));
        _obj.updateMatrix();
        shardMesh.setMatrixAt(i, _obj.matrix);
      }
      shardMesh.instanceMatrix.needsUpdate = true;

      // Rising aura embers
      const posAttr = emberGeo.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < EMBER_COUNT; i++) {
        const iy = i * 3 + 1;
        arr[iy] += emberSpeeds[i] * delta * (0.7 + auraPower * 0.7);
        if (arr[iy] > 4.2) {
          arr[iy] = -2.25;
        }
      }
      posAttr.needsUpdate = true;

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [variant]);

  return (
    <div ref={mountRef} className={`relative w-full h-full overflow-hidden ${className}`}>
      {webglFailed && (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[#07070A]"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(225,29,72,0.28) 0%, rgba(168,85,247,0.18) 38%, rgba(6,182,212,0.12) 64%, rgba(7,7,10,1) 100%)',
          }}
        />
      )}
    </div>
  );
};
