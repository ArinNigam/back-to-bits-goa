// The monsoon you can see: rain with splashes, drops on the lens, lightning with delayed thunder, morning
// mist, a rainbow after showers, and the pattern of showers itself. Reads game.env; adds no lights and no
// render passes. At most five draw calls, none at all under a clear noon sky.
import * as THREE from 'three';
import type { Game } from '../core/game';
import { Director, type WeatherMode } from './weather/director';
import { LensDrops } from './weather/lens';
import { updateLook } from './weather/look';
import { Mist } from './weather/mist';
import { Rain } from './weather/rain';
import { RoofMap } from './weather/roofs';
import { SkyFx } from './weather/skyfx';

export const order = 110;

export default function install(game: Game): void {
  const roofs = new RoofMap(game);
  const rain = new Rain(game, roofs);
  const lens = game.quality.tier === 'low' ? null : new LensDrops(game);
  const mist = new Mist(game);
  const sky = new SkyFx(game);
  const director = new Director(game);
  sky.onRainbow = () => director.rainbow();

  // new ground is looked up faster while it is raining hard on a fast machine
  const rays = game.quality.tier === 'low' ? 5 : 10;
  updateLook(game);

  game.add({
    name: 'weather',
    update(dt: number) {
      const e = game.env;
      const wet = e.rain > 0.01;
      sky.haze = mist.strength;
      sky.update(dt);
      if (wet) roofs.look(dt);
      director.update(dt, roofs.playerCovered);
    },
    // after the camera has moved, so nothing lags a frame behind it
    lateUpdate(dt: number) {
      const e = game.env;
      updateLook(game);
      if (e.rain > 0.01) roofs.fill(rays);
      rain.update(dt, 1 - THREE.MathUtils.smoothstep(e.indoor, 0.15, 0.85));
      lens?.update(dt, !roofs.covered);
      mist.update(dt);
    },
    // photo mode: the drops hang in the air while the camera and the clock move
    pausedUpdate(dt: number) {
      mist.update(0);
      sky.haze = mist.strength;
      sky.look(0);
      updateLook(game);
      if (game.env.rain > 0.01) {
        roofs.look(dt);
        roofs.fill(rays);
      }
      rain.look();
    },
  } as { name: string; update(dt: number): void; lateUpdate(dt: number): void; pausedUpdate(dt: number): void });

  game.services.set('weather', {
    /** 'auto' | 'clear' | 'monsoon'; saved under `weatherMode` */
    get mode() {
      return director.mode;
    },
    setMode: (m: WeatherMode) => director.setMode(m),
    /** a roof over the player's head (kept up to date while it rains) */
    get sheltered() {
      return roofs.playerCovered;
    },
    get rainbow() {
      return sky.rainbow;
    },
    strike: (distance?: number, bearing?: number, forked?: boolean) => sky.strike(distance, bearing, forked),
    startRainbow: (seconds?: number) => sky.startRainbow(seconds),
  });
}
