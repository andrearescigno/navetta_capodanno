import {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  DirectionalLight, Float32BufferAttribute, Fog, Group, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PointLight, Points, PointsMaterial, Scene,
  SpotLight, Sprite, SpriteMaterial, WebGLRenderer,
} from 'three';
import { sceneState } from './sceneState';

const NIGHT = 0x161c2a;
const PAINT = 0xe3ead2;
const TAIL = 0xff2b36;

function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,.55)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

function buildRoad(scene: Scene, glow: (color: number, size: number, opacity: number) => Sprite): void {
  const road = new Mesh(new PlaneGeometry(9, 700), new MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.position.z = -330;
  scene.add(road);
  const ground = new Mesh(new PlaneGeometry(900, 900), new MeshStandardMaterial({ color: 0x1a1e27, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, -330);
  scene.add(ground);

  const lineMat = new MeshStandardMaterial({ color: 0xd8dccd, roughness: 0.8 });
  const dashes = new InstancedMesh(new PlaneGeometry(0.16, 2.6), lineMat, 120);
  const d = new Object3D();
  for (let i = 0; i < 120; i++) {
    d.position.set(0, 0.01, 8 - i * 6);
    d.rotation.x = -Math.PI / 2;
    d.updateMatrix();
    dashes.setMatrixAt(i, d.matrix);
  }
  scene.add(dashes);
  for (const x of [-4.2, 4.2]) {
    const e = new Mesh(new PlaneGeometry(0.12, 700), lineMat);
    e.rotation.x = -Math.PI / 2;
    e.position.set(x, 0.01, -330);
    scene.add(e);
  }

  const poleMat = new MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7 });
  const lampMat = new MeshBasicMaterial({ color: 0xffc677 });
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1;
    const z = -6 - i * 28;
    const pole = new Mesh(new CylinderGeometry(0.06, 0.09, 5.2, 8), poleMat);
    pole.position.set(side * 5.6, 2.6, z);
    const arm = new Mesh(new BoxGeometry(1.4, 0.07, 0.07), poleMat);
    arm.position.set(side * 4.95, 5.15, z);
    const head = new Mesh(new BoxGeometry(0.5, 0.12, 0.25), lampMat);
    head.position.set(side * 4.35, 5.08, z);
    const halo = glow(0xffb85c, 3.2, 0.75);
    halo.position.set(side * 4.35, 5, z);
    const pool = glow(0xffb85c, 7, 0.16);
    pool.position.set(side * 3.6, 0.05, z);
    scene.add(pole, arm, head, halo, pool);
  }

  const pts: number[] = [];
  for (let i = 0; i < 500; i++) pts.push((Math.random() - 0.5) * 500, 25 + Math.random() * 140, -180 - Math.random() * 120);
  const stars = new BufferGeometry();
  stars.setAttribute('position', new Float32BufferAttribute(pts, 3));
  scene.add(new Points(stars, new PointsMaterial({ color: 0xcfd8ea, size: 0.6, fog: false, transparent: true, opacity: 0.8 })));
}

type Car = { group: Group; wheels: Mesh[]; tailMat: MeshBasicMaterial; tailGlows: Sprite[] };

/** Low-poly car seen from behind, driving towards -z. */
function buildCar(glow: (color: number, size: number, opacity: number) => Sprite): Car {
  const group = new Group();
  const paint = new MeshStandardMaterial({ color: PAINT, roughness: 0.42, metalness: 0.25 });
  const dark = new MeshStandardMaterial({ color: 0x1d2026, roughness: 0.6 });
  const glass = new MeshStandardMaterial({ color: 0x0f141d, roughness: 0.15, metalness: 0.7 });

  const body = new Mesh(new BoxGeometry(1.92, 0.64, 4.4), paint);
  body.position.y = 0.64;
  const cabin = new Mesh(new BoxGeometry(1.7, 0.62, 2.4), paint);
  cabin.position.set(0, 1.27, 0.2);
  const rearWin = new Mesh(new PlaneGeometry(1.44, 0.44), glass);
  rearWin.position.set(0, 1.29, 1.401);
  group.add(body, cabin, rearWin);
  for (const s of [-1, 1]) {
    const w = new Mesh(new PlaneGeometry(2.05, 0.42), glass);
    w.rotation.y = (s * Math.PI) / 2;
    w.position.set(s * 0.851, 1.29, 0.2);
    const mirror = new Mesh(new BoxGeometry(0.16, 0.12, 0.22), paint);
    mirror.position.set(s * 1.04, 1.05, -0.95);
    group.add(w, mirror);
  }
  const bumper = new Mesh(new BoxGeometry(1.98, 0.2, 0.14), dark);
  bumper.position.set(0, 0.38, 2.2);
  const plate = new Mesh(new BoxGeometry(0.52, 0.12, 0.02), new MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.5 }));
  plate.position.set(0, 0.64, 2.205);
  group.add(bumper, plate);

  const tailMat = new MeshBasicMaterial({ color: TAIL });
  const tailGlows: Sprite[] = [];
  for (const s of [-1, 1]) {
    const t = new Mesh(new BoxGeometry(0.44, 0.14, 0.04), tailMat);
    t.position.set(s * 0.7, 0.8, 2.215);
    const g = glow(TAIL, 0.9, 0.9);
    g.position.set(s * 0.7, 0.8, 2.3);
    group.add(t, g);
    tailGlows.push(g);
  }
  const tailLight = new PointLight(TAIL, 1.6, 5, 1.6);
  tailLight.position.set(0, 0.15, 3.4);
  const head = new SpotLight(0xfff0cf, 60, 45, 0.5, 0.6, 1.2);
  head.position.set(0, 0.8, -2.3);
  head.target.position.set(0, 0, -22);
  group.add(tailLight, head, head.target);

  const wheels: Mesh[] = [];
  for (const x of [-0.92, 0.92]) {
    for (const z of [-1.45, 1.4]) {
      const w = new Mesh(new CylinderGeometry(0.37, 0.37, 0.3, 22), dark);
      w.rotation.z = Math.PI / 2;
      w.position.set(x, 0.37, z);
      group.add(w);
      wheels.push(w);
    }
  }
  return { group, wheels, tailMat, tailGlows };
}

function start(): void {
  const root = document.documentElement;
  if (root.classList.contains('no-3d')) return;
  const intro = document.getElementById('intro');
  const canvas = document.getElementById('scene') as HTMLCanvasElement | null;
  const title = document.getElementById('title');
  const hint = document.getElementById('hint');
  const fade = document.getElementById('fade');
  if (!intro || !canvas || !title || !hint || !fade) return;

  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;

  const scene = new Scene();
  scene.background = new Color(NIGHT);
  scene.fog = new Fog(NIGHT, 16, 140);
  scene.add(new HemisphereLight(0x7f95bd, 0x15181f, 0.9));
  const moon = new DirectionalLight(0xaebfe0, 0.9);
  moon.position.set(-6, 10, 12);
  scene.add(moon);

  const tex = glowTexture();
  const glow = (color: number, size: number, opacity: number) => {
    const s = new Sprite(new SpriteMaterial({ map: tex, color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false }));
    s.scale.set(size, size, 1);
    return s;
  };
  buildRoad(scene, glow);
  const car = buildCar(glow);
  scene.add(car.group);

  const camera = new PerspectiveCamera(40, 1, 0.1, 500);
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = camera.aspect < 0.8 ? 58 : 40;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  const progress = () => {
    const max = intro.offsetHeight - window.innerHeight;
    return max > 0 ? -intro.getBoundingClientRect().top / max : 0;
  };

  const frame = (now: number) => {
    const p = Math.min(1, Math.max(0, progress()));
    const s = sceneState(p);
    car.group.position.z = s.carZ;
    car.group.position.y = p < 0.01 ? Math.sin(now * 0.045) * 0.006 : 0; // motore al minimo
    for (const w of car.wheels) w.rotation.x = s.carZ / 0.37;
    car.tailMat.color.setRGB(s.brake, 0.17 * s.brake, 0.21 * s.brake);
    for (const g of car.tailGlows) (g.material as SpriteMaterial).opacity = 0.9 * s.brake;

    camera.position.set(0, 2.5 - p * 0.7, 10.5);
    camera.lookAt(0, 0.9, -14);

    title.style.opacity = String(s.titleOpacity);
    title.style.transform = `translateY(${-p * 160}px)`;
    hint.style.opacity = String(s.hintOpacity);
    fade.style.opacity = String(s.fadeOpacity);

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

try {
  start();
} catch (e) {
  document.documentElement.classList.add('no-3d');
  console.error('Scena 3D non disponibile', e);
}
