import {
  BoxGeometry, CylinderGeometry, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, Shape, ShapeGeometry, Sprite, Texture, TorusGeometry,
} from 'three';

/** Kia Carens III (2013–2019), metres. */
export const CARENS = { length: 4.525, width: 1.805, height: 1.61, wheelbase: 2.75 };

export type CarParts = {
  group: Group;
  body: Mesh;
  wheels: Group[];
  tailMat: MeshBasicMaterial;
  tailGlows: Sprite[];
};

type Glow = (color: number, size: number, opacity: number) => Sprite;

/** Draws the text of a badge or number plate; absent in tests and when no canvas is available. */
export type Decal = (kind: 'badge' | 'plate', text: string) => Texture | null;

export const BADGE_TEXT = 'KIA';
export const PLATE_TEXT = 'RESCIO';

const BEVEL = 0.05; // rounding of the body edges; the side profile below is inset by this much
const FRONT_AXLE = -1.3775;
const REAR_AXLE = FRONT_AXLE + CARENS.wheelbase;
const WHEEL_R = 0.32;
const TAIL = 0xff2b36;

/**
 * Side profile of the body (z along the car, y up), inset by BEVEL: the extrusion bevel grows it
 * back to the real outline. Front at -z, rear at +z.
 */
function sideProfile(): Shape {
  const s = new Shape();
  s.moveTo(-2.15, 0.27);
  s.quadraticCurveTo(-2.2125, 0.3, -2.2125, 0.45); // front bumper
  s.lineTo(-2.2, 0.6);
  s.quadraticCurveTo(-2.17, 0.76, -2.0, 0.8); // nose
  s.quadraticCurveTo(-1.6, 0.9, -1.3, 0.97); // bonnet
  s.lineTo(-1.25, 0.98);
  s.quadraticCurveTo(-0.7, 1.3, -0.25, 1.48); // windscreen
  s.quadraticCurveTo(0.6, 1.52, 1.9, 1.49); // roof
  s.quadraticCurveTo(2.12, 1.48, 2.16, 1.44); // spoiler edge
  s.lineTo(2.19, 0.98); // rear window, almost upright as on an MPV
  s.quadraticCurveTo(2.2125, 0.8, 2.2125, 0.55); // tailgate
  s.quadraticCurveTo(2.2125, 0.3, 2.15, 0.27); // rear bumper
  const arch = (axle: number) => {
    s.lineTo(axle + 0.45, 0.27);
    s.lineTo(axle + 0.45, 0.3);
    s.absarc(axle, 0.3, 0.45, 0, Math.PI, false);
    s.lineTo(axle - 0.45, 0.27);
  };
  arch(REAR_AXLE);
  arch(FRONT_AXLE);
  s.lineTo(-2.15, 0.27);
  return s;
}

/** Extrudes a side shape across the car's width and centres it on x. */
function acrossWidth(shape: Shape, depth: number, bevel: boolean): ExtrudeGeometry {
  const g = new ExtrudeGeometry(shape, {
    depth, steps: 1, curveSegments: 28,
    bevelEnabled: bevel, bevelThickness: BEVEL, bevelSize: BEVEL, bevelSegments: 6,
  });
  g.rotateY(-Math.PI / 2); // shape x → car z, extrusion → car -x
  g.translate(depth / 2, 0, 0);
  return g;
}

/** Real cars narrow towards the roof (tumblehome): 1 at the beltline, ~0.87 at the roof. */
export function taperAt(y: number): number {
  const t = Math.min(1, Math.max(0, (y - 0.95) / (1.56 - 0.95)));
  return 1 - 0.13 * t * t * (3 - 2 * t);
}

function taper(g: ExtrudeGeometry): ExtrudeGeometry {
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * taperAt(pos.getY(i)));
  pos.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** Rear window: wider at the bottom, following the tapered tailgate. */
function rearWindowShape(): Shape {
  const s = new Shape();
  const bw = 0.64, tw = 0.54, h = 0.17, r = 0.07;
  s.moveTo(-bw + r, -h);
  s.lineTo(bw - r, -h);
  s.quadraticCurveTo(bw, -h, bw - 0.004, -h + r);
  s.lineTo(tw + 0.004, h - r);
  s.quadraticCurveTo(tw, h, tw - r, h);
  s.lineTo(-tw + r, h);
  s.quadraticCurveTo(-tw, h, -tw - 0.004, h - r);
  s.lineTo(-bw + 0.004, -h + r);
  s.quadraticCurveTo(-bw, -h, -bw + r, -h);
  return s;
}

function box(w: number, h: number, d: number, mat: MeshStandardMaterial | MeshBasicMaterial, x: number, y: number, z: number): Mesh {
  const m = new Mesh(new BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function wheel(rubber: MeshStandardMaterial, alloy: MeshStandardMaterial, side: number): Group {
  const g = new Group();
  const tyre = new Mesh(new CylinderGeometry(WHEEL_R, WHEEL_R, 0.21, 32), rubber);
  tyre.rotation.z = Math.PI / 2;
  const rim = new Mesh(new CylinderGeometry(0.205, 0.205, 0.215, 32), alloy);
  rim.rotation.z = Math.PI / 2;
  const hub = new Mesh(new CylinderGeometry(0.05, 0.05, 0.225, 16), rubber);
  hub.rotation.z = Math.PI / 2;
  g.add(tyre, rim, hub);
  for (let i = 0; i < 5; i++) {
    const spoke = new Mesh(new BoxGeometry(0.02, 0.36, 0.055), alloy);
    spoke.position.x = side * 0.11;
    spoke.rotation.x = (i * 2 * Math.PI) / 5;
    g.add(spoke);
  }
  return g;
}

/** A white Kia Carens III seen from behind, driving towards -z, wheels on y = 0. */
export function buildCarens(glow: Glow, decal?: Decal): CarParts {
  const group = new Group();
  const paint = new MeshPhysicalMaterial({ color: 0xf3f4f1, roughness: 0.3, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 });
  const glass = new MeshPhysicalMaterial({ color: 0x0b0f16, roughness: 0.05, metalness: 0.2, clearcoat: 1 });
  const black = new MeshStandardMaterial({ color: 0x15171b, roughness: 0.7 });
  const chrome = new MeshStandardMaterial({ color: 0xd9dde3, roughness: 0.18, metalness: 1 });
  const rubber = new MeshStandardMaterial({ color: 0x111214, roughness: 0.9 });
  const alloy = new MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.25, metalness: 0.9 });
  const tailMat = new MeshBasicMaterial({ color: TAIL });
  const tailDark = new MeshStandardMaterial({ color: 0x5a0d12, roughness: 0.2, metalness: 0.3 });

  const innerWidth = CARENS.width - 2 * BEVEL;
  const body = new Mesh(taper(acrossWidth(sideProfile(), innerWidth, true)), paint);
  group.add(body);

  // Side windows as one dark band (blacked-out B/C pillars, like the real car).
  const band = new Shape();
  band.moveTo(-1.05, 1.06);
  band.lineTo(-0.35, 1.45);
  band.quadraticCurveTo(0.6, 1.49, 1.85, 1.46);
  band.quadraticCurveTo(2.08, 1.45, 2.12, 1.38);
  band.lineTo(2.15, 1.12);
  band.lineTo(1.75, 1.09);
  band.lineTo(-1.05, 1.03);
  group.add(new Mesh(taper(acrossWidth(band, CARENS.width + 0.008, false)), glass));

  // Rear window, wiper, spoiler with third brake light.
  const tilt = -Math.atan2(0.03, 0.46);
  const rearWin = new Mesh(new ShapeGeometry(rearWindowShape()), glass);
  rearWin.position.set(0, 1.235, 2.232);
  rearWin.rotation.x = tilt;
  const wiper = box(0.42, 0.012, 0.01, black, -0.12, 1.085, 2.245);
  wiper.rotation.z = 0.12;
  const spoiler = box(1.3, 0.045, 0.16, paint, 0, 1.505, 2.17);
  spoiler.rotation.x = 0.12;
  const brake3 = box(0.36, 0.022, 0.01, tailMat, 0, 1.478, 2.248);
  group.add(rearWin, wiper, spoiler, brake3);

  // Tail lights: horizontal clusters on the corners, wrapping onto the sides.
  const tailGlows: Sprite[] = [];
  for (const s of [-1, 1]) {
    const back = box(0.4, 0.15, 0.03, tailDark, s * 0.69, 1.0, 2.248);
    const led = box(0.36, 0.03, 0.012, tailMat, s * 0.7, 1.035, 2.266);
    const ledLow = box(0.24, 0.02, 0.012, tailMat, s * 0.76, 0.965, 2.266);
    const ledEdge = box(0.02, 0.1, 0.012, tailMat, s * 0.87, 1.0, 2.266);
    const wrap = box(0.03, 0.14, 0.32, tailDark, s * 0.9, 1.0, 2.06);
    const wrapLed = box(0.012, 0.03, 0.28, tailMat, s * 0.917, 1.035, 2.06);
    const reflector = box(0.16, 0.035, 0.012, tailMat, s * 0.7, 0.43, 2.262);
    const g = glow(TAIL, 0.75, 0.85);
    g.position.set(s * 0.72, 1.02, 2.33);
    group.add(back, led, ledLow, ledEdge, wrap, wrapLed, reflector, g);
    tailGlows.push(g);
  }

  // Tailgate details: chrome strip, oval badge, number plate, black diffuser.
  group.add(box(0.98, 0.022, 0.012, chrome, 0, 0.955, 2.257));
  const badge = new Mesh(new TorusGeometry(0.055, 0.008, 8, 40), chrome);
  badge.scale.set(1.7, 1, 1);
  badge.position.set(0, 0.9, 2.258);
  const plateFrame = box(0.58, 0.15, 0.012, black, 0, 0.77, 2.258);
  const plateTex = decal?.('plate', PLATE_TEXT) ?? null;
  const plateMat = plateTex
    ? new MeshStandardMaterial({ map: plateTex, roughness: 0.5, emissive: 0xffffff, emissiveMap: plateTex, emissiveIntensity: 0.3 }) // lit by the plate light
    : new MeshStandardMaterial({ color: 0xf4f4ee, roughness: 0.5 });
  const plate = new Mesh(new PlaneGeometry(0.52, 0.11), plateMat);
  plate.position.set(0, 0.77, 2.266);
  group.add(plate);
  if (!plateTex) group.add(box(0.045, 0.11, 0.011, new MeshStandardMaterial({ color: 0x1f3fa6, roughness: 0.5 }), -0.237, 0.77, 2.267));
  const badgeTex = decal?.('badge', BADGE_TEXT) ?? null;
  if (badgeTex) {
    const face = new Mesh(
      new PlaneGeometry(0.184, 0.104),
      new MeshStandardMaterial({ map: badgeTex, transparent: true, roughness: 0.35, metalness: 0.4 }),
    );
    face.position.set(0, 0.9, 2.259);
    group.add(face);
  }
  const diffuser = box(1.5, 0.13, 0.06, black, 0, 0.3, 2.235);
  const bumperLine = box(1.7, 0.008, 0.01, black, 0, 0.6, 2.262);
  group.add(bumperLine);
  group.add(badge, plateFrame, diffuser);

  // Roof rails, mirrors.
  for (const s of [-1, 1]) {
    group.add(box(0.045, 0.05, 2.1, chrome, s * 0.68 * taperAt(1.56), 1.585, 0.65));
    const mirror = box(0.17, 0.13, 0.24, paint, s * 0.98, 1.06, -1.05);
    const mirrorArm = box(0.1, 0.05, 0.1, black, s * 0.9, 1.02, -1.05);
    group.add(mirror, mirrorArm);
  }

  // Wheels in the arches.
  const wheels: Group[] = [];
  for (const z of [FRONT_AXLE, REAR_AXLE]) {
    for (const s of [-1, 1]) {
      const w = wheel(rubber, alloy, s);
      w.position.set(s * 0.795, WHEEL_R, z);
      group.add(w);
      wheels.push(w);
    }
  }

  return { group, body, wheels, tailMat, tailGlows };
}
