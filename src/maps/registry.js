// Made by tools/gis/build_map.py. Do not edit.
import { map as dubuque } from './dubuque/index.js';
import { map as duluth } from './duluth/index.js';
import { map as stlouis } from './stlouis/index.js';

export const MAPS = { dubuque, duluth, stlouis };

export const TERRAIN = {
  dubuque: () => import('./dubuque/terrain.js'),
  duluth: () => import('./duluth/terrain.js'),
  stlouis: () => import('./stlouis/terrain.js'),
};
