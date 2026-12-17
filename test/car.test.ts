import { Box3, Mesh, MeshStandardMaterial, Sprite, Texture, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildCarens, CARENS } from '../client/car';

// Kia Carens III (2013–2019): 4525 × 1805 × 1610 mm, passo 2750 mm.
describe('buildCarens', () => {
  const car = buildCarens(() => new Sprite());
  const body = new Box3().setFromObject(car.body);
  const all = new Box3().setFromObject(car.group);
  const size = body.getSize(new Vector3());

  it('has the real body length and width', () => {
    expect(CARENS).toEqual({ length: 4.525, width: 1.805, height: 1.61, wheelbase: 2.75 });
    expect(Math.abs(size.z - 4.525)).toBeLessThan(0.03);
    expect(Math.abs(size.x - 1.805)).toBeLessThan(0.03);
  });

  it('sits on the ground and reaches the real height with roof rails', () => {
    expect(Math.abs(all.max.y - 1.61)).toBeLessThan(0.03);
    expect(Math.abs(all.min.y)).toBeLessThan(0.01);
    expect(body.min.y).toBeGreaterThan(0.15);
  });

  it('has four wheels on the real wheelbase, rear axle behind the cabin', () => {
    expect(car.wheels).toHaveLength(4);
    const zs = [...new Set(car.wheels.map((w) => w.position.z.toFixed(3)))].map(Number).sort((a, b) => a - b);
    expect(zs).toHaveLength(2);
    expect(Math.abs(zs[1] - zs[0] - 2.75)).toBeLessThan(0.001);
  });

  it('faces -z with the tail lights at the back', () => {
    expect(car.tailGlows.length).toBeGreaterThanOrEqual(2);
    for (const g of car.tailGlows) expect(g.position.z).toBeGreaterThan(2);
  });

  it('writes KIA in the badge and RESCIO on the number plate', () => {
    const asked: string[] = [];
    const textures = new Map<string, Texture>();
    const parts = buildCarens(() => new Sprite(), (kind, text) => {
      asked.push(`${kind}:${text}`);
      const t = new Texture();
      textures.set(kind, t);
      return t;
    });
    expect(asked.sort()).toEqual(['badge:KIA', 'plate:RESCIO']);
    const maps: Texture[] = [];
    parts.group.traverse((o) => {
      if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.material.map) maps.push(o.material.map);
    });
    expect(maps).toContain(textures.get('badge'));
    expect(maps).toContain(textures.get('plate'));
  });
});
