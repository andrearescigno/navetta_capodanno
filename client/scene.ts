import {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry,
  DirectionalLight, Float32BufferAttribute, Fog, HemisphereLight, InstancedMesh, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Scene,
  PMREMGenerator, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildCarens, type Decal } from './car';
import { sceneState } from './sceneState';

const NIGHT = 0x161c2a;
const TAIL = 0xff2b36;

/** Soft dark ellipse under the car (stretched to the plane's shape). */
function shadowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(0,0,0,0.85)');
  r.addColorStop(0.55, 'rgba(0,0,0,0.6)');
  r.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return new CanvasTexture(c);
}

const DECAL_FONT = '"Archivo", "Arial Narrow", Arial, sans-serif';

/** Italian number plate: blue EU band on the left, blue band on the right, black text. */
function drawPlate(g: CanvasRenderingContext2D, text: string): void {
  const w = g.canvas.width, h = g.canvas.height;
  g.fillStyle = '#f6f6f2';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1f3fa6';
  g.fillRect(0, 0, 92, h);
  g.fillRect(w - 92, 0, 92, h);
  g.fillStyle = '#ffd400';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath();
    g.arc(46 + Math.cos(a) * 26, 70 + Math.sin(a) * 26, 4.5, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = '#ffffff';
  g.font = `bold 64px ${DECAL_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText('I', 46, 196);
  g.fillStyle = '#111111';
  g.font = `700 172px ${DECAL_FONT}`;
  g.textBaseline = 'middle';
  const max = w - 2 * 92 - 60;
  const scale = Math.min(1, max / g.measureText(text).width);
  g.save();
  g.translate(w / 2, h / 2 + 6);
  g.scale(scale, 1);
  g.fillText(text, 0, 0);
  g.restore();
}

/** Oval badge: dark red field with silver letters (the ring itself is modelled in chrome). */
function drawBadge(g: CanvasRenderingContext2D, text: string): void {
  const w = g.canvas.width, h = g.canvas.height;
  g.clearRect(0, 0, w, h);
  const field = g.createLinearGradient(0, 0, 0, h);
  field.addColorStop(0, '#c4222d');
  field.addColorStop(1, '#7d0f17');
  g.fillStyle = field;
  g.beginPath();
  g.ellipse(w / 2, h / 2, w / 2 - 2, h / 2 - 2, 0, 0, Math.PI * 2);
  g.fill();
  const metal = g.createLinearGradient(0, h * 0.25, 0, h * 0.75);
  metal.addColorStop(0, '#ffffff');
  metal.addColorStop(1, '#b9bec6');
  g.fillStyle = metal;
  g.font = `800 ${Math.round(h * 0.62)}px ${DECAL_FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, h / 2 + h * 0.03);
}

/** Canvas textures for badge and plate, redrawn once the self-hosted font has loaded. */
function decalTextures(anisotropy: number): Decal {
  return (kind, text) => {
    const c = document.createElement('canvas');
    c.width = kind === 'plate' ? 1040 : 368;
    c.height = kind === 'plate' ? 220 : 208;
    const g = c.getContext('2d');
    if (!g) return null;
    const draw = () => (kind === 'plate' ? drawPlate(g, text) : drawBadge(g, text));
    draw();
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = anisotropy;
    document.fonts?.load(`800 64px "Archivo"`).then(() => {
      draw();
      t.needsUpdate = true;
    }).catch(() => {});
    return t;
  };
}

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

  // Soft reflections on the white paint and the glass.
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.35;

  const car = buildCarens(glow, decalTextures(renderer.capabilities.getMaxAnisotropy()));
  // Contact shadow under the car.
  const shadow = new Mesh(
    new PlaneGeometry(2.5, 5.6),
    new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  car.group.add(shadow);
  // Red glow of the tail lights on the road behind, without tinting the white tailgate.
  const tailOnRoad = new SpotLight(TAIL, 4, 7, 0.9, 0.8, 1.5);
  tailOnRoad.position.set(0, 0.5, 2.45);
  tailOnRoad.target.position.set(0, 0, 5);
  // Headlights lighting the road ahead.
  const head = new SpotLight(0xfff0cf, 60, 45, 0.5, 0.6, 1.2);
  head.position.set(0, 0.8, -2.4);
  head.target.position.set(0, 0, -22);
  car.group.add(tailOnRoad, tailOnRoad.target, head, head.target);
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
    for (const w of car.wheels) w.rotation.x = s.carZ / 0.32;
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
