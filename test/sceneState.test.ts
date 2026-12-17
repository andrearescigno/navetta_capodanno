import { expect, it } from 'vitest';
import { sceneState } from '../client/sceneState';

it('starts parked with title and hint visible', () => {
  expect(sceneState(0)).toMatchObject({ carZ: -0, titleOpacity: 1, hintOpacity: 1, fadeOpacity: 0, brake: 1 });
});

it('ends far away, faded into the asphalt', () => {
  expect(sceneState(1)).toMatchObject({ carZ: -150, titleOpacity: 0, hintOpacity: 0, fadeOpacity: 1 });
  expect(sceneState(1).brake).toBeCloseTo(0.65);
});

it('accelerates: halfway is well under half the distance', () => {
  expect(sceneState(0.5).carZ).toBeGreaterThan(-150 * 0.25);
});

it('clamps progress to 0..1', () => {
  expect(sceneState(-1)).toEqual(sceneState(0));
  expect(sceneState(2)).toEqual(sceneState(1));
});
