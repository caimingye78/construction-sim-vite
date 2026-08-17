import * as THREE from 'three';
import { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeGround, makeYardMarker } from './geometry';
import { PhysicsWorld } from './physics';
import { Crane, Truck, Robot } from './entities';
import { Simulation } from './sim';
import { YARD_VIEW } from './camera-presets';

const canvas = document.getElementById('scene') as HTMLCanvasElement;

/* ---------------- 渲染器（WebGPU 优先，WebGL fallback） ---------------- */
async function createRenderer(): Promise<{
  renderer: WebGPURenderer | THREE.WebGLRenderer;
  isWebGPU: boolean;
}> {
  const opts = { canvas, antialias: true } as const;
  const hasWebGPU = !!(navigator as unknown as { gpu?: unknown }).gpu;
  if (hasWebGPU) {
    try {
      const r = new WebGPURenderer(opts);
      await r.init();
      return { renderer: r, isWebGPU: true };
    } catch (e) {
      console.warn('WebGPU init failed, falling back to WebGL:', e);
    }
  }
  return { renderer: new THREE.WebGLRenderer(opts), isWebGPU: false };
}

/* ---------------- UI 绑定 ---------------- */
const logBody = document.getElementById('log-body')!;
const progressFill = document.getElementById('progress-fill')!;
const progressText = document.getElementById('progress-text')!;
const taskText = document.getElementById('task-text')!;
const banner = document.getElementById('banner')!;
const bannerStats = document.getElementById('banner-stats')!;
const rendererTag = document.getElementById('renderer-tag')!;
const physTag = document.getElementById('phys-tag')!;
const btnPause = document.getElementById('btn-pause')!;
const btnReset = document.getElementById('btn-reset')!;
const btnCam = document.getElementById('btn-cam')!;
const speedBtns = document.querySelectorAll<HTMLButtonElement>('.speed');

function addLog(text: string, cls = '') {
  const line = document.createElement('div');
  line.className = 'log-line ' + cls;
  const t = new Date();
  const stamp = t.toTimeString().slice(0, 8);
  line.innerHTML = `<span class="t">${stamp}</span>${text}`;
  logBody.appendChild(line);
  while (logBody.childElementCount > 200) logBody.removeChild(logBody.firstChild!);
  logBody.scrollTop = logBody.scrollHeight;
}

/* ---------------- 主流程 ---------------- */
async function main() {
  const { renderer, isWebGPU } = await createRenderer();
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  rendererTag.textContent = isWebGPU ? 'WebGPU' : 'WebGL';

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e1520);
  scene.fog = new THREE.Fog(0x0e1520, 60, 160);

  const camera = new THREE.PerspectiveCamera(
    55,
    window.innerWidth / window.innerHeight,
    0.1,
    300,
  );
  camera.position.set(...YARD_VIEW);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI / 2.05;
  controls.minDistance = 4;
  controls.maxDistance = 90;

  /* 灯光 */
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x1a1f28, 0.75));
  const sun = new THREE.DirectionalLight(0xfff2d9, 2.6);
  sun.position.set(24, 34, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -30;
  sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30;
  sun.shadow.camera.bottom = -30;
  sun.shadow.camera.far = 90;
  scene.add(sun);

  /* 地面 + 装饰 */
  const ground = makeGround(160);
  scene.add(ground);
  const grid = new THREE.GridHelper(160, 40, 0x2c3a52, 0x1d2736);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.55;
  grid.position.y = 0.02;
  scene.add(grid);

  const yardMarker = makeYardMarker(6);
  yardMarker.position.set(-8, 0.03, -4);
  scene.add(yardMarker);

  const markerMat = new THREE.LineBasicMaterial({ color: 0x4dd0ff, transparent: true, opacity: 0.5 });
  const markerGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-BLD_X, -0.2, -BLD_Z),
    new THREE.Vector3(BLD_X, -0.2, -BLD_Z),
    new THREE.Vector3(BLD_X, -0.2, BLD_Z),
    new THREE.Vector3(-BLD_X, -0.2, BLD_Z),
    new THREE.Vector3(-BLD_X, -0.2, -BLD_Z),
  ]);
  scene.add(new THREE.Line(markerGeo, markerMat));

  /* 物理 */
  const physics = new PhysicsWorld();
  await physics.init();
  physics.addGround(80);
  physics.addYardGround(4, -8, -4);
  physTag.textContent = '物理引擎: Rapier 0.20.0 ✅';

  /* 设备 */
  const crane = new Crane();
  scene.add(crane.group);
  const truck = new Truck();
  scene.add(truck.group);
  const robot = new Robot();
  scene.add(robot.group);

  /* 模拟 */
  const sim = new Simulation(scene, physics, crane, truck, robot, {
    onLog: addLog,
    onProgress: (done, total) => {
      progressFill.style.width = (done / total) * 100 + '%';
      progressText.textContent = `${done} / ${total} 组件`;
    },
    onTask: (text) => {
      taskText.textContent = text;
    },
    onPhase: () => {},
    onDone: (stats) => {
      bannerStats.innerHTML = `
        组件总数：<b>${stats.total}</b>　楼层：<b>${stats.floors}</b><br/>
        施工耗时：<b>${stats.timeSec.toFixed(1)}s</b>　渲染：<b>${isWebGPU ? 'WebGPU' : 'WebGL'}</b>　物理：<b>Rapier</b>
      `;
      banner.classList.remove('hidden');
    },
    onCamFocus: (pos) => {
      controls.target.lerp(new THREE.Vector3(...pos), 0.08);
    },
  });

  sim.begin();
  addLog('场景初始化完成，施工开始', 'sys');

  /* 按钮 */
  btnPause.addEventListener('click', () => {
    const p = !sim.isPaused;
    sim.setPaused(p);
    btnPause.textContent = p ? '▶ 继续' : '⏸ 暂停';
  });
  btnReset.addEventListener('click', () => location.reload());
  btnCam.addEventListener('click', () => {
    camFollow = !camFollow;
    btnCam.classList.toggle('active', camFollow);
  });
  speedBtns.forEach((b) => {
    b.addEventListener('click', () => {
      speedBtns.forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      sim.setSpeed(Number(b.dataset.speed));
    });
  });

  /* 相机跟随开关 */
  let camFollow = false;
  btnCam.classList.toggle('active', camFollow);

  /* resize */
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  /* 动画循环 */
  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = (now - last) / 1000;
    last = now;

    physics.step(dt);
    sim.update(dt);

    // 相机跟随（吊钩/机器人）
    if (camFollow) {
      const fp = sim.focusPoint;
      if (fp) {
        controls.target.lerp(fp, 0.06);
      }
    }

    controls.update();
    renderer.render(scene, camera);
  });
}

/* 建筑占地区域常量（与 building.ts 一致） */
const BLD_X = 3.6;
const BLD_Z = 2.6;

main().catch((e) => {
  console.error(e);
  addLog('初始化失败：' + e.message, 'danger');
});
