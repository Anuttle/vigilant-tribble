// Made by tools/gis/build_map.py. Do not edit.
import { map as chicago } from './chicago/index.js';
import { map as cincinnati } from './cincinnati/index.js';
import { map as deadwood } from './deadwood/index.js';
import { map as dubuque } from './dubuque/index.js';
import { map as duluth } from './duluth/index.js';
import { map as fargo } from './fargo/index.js';
import { map as indianapolis } from './indianapolis/index.js';
import { map as marquette } from './marquette/index.js';
import { map as milwaukee } from './milwaukee/index.js';
import { map as omaha } from './omaha/index.js';
import { map as stlouis } from './stlouis/index.js';
import { map as wichita } from './wichita/index.js';

export const MAPS = { chicago, cincinnati, deadwood, dubuque, duluth, fargo, indianapolis, marquette, milwaukee, omaha, stlouis, wichita };

export const TERRAIN = {
  chicago: () => import('./chicago/terrain.js'),
  cincinnati: () => import('./cincinnati/terrain.js'),
  deadwood: () => import('./deadwood/terrain.js'),
  dubuque: () => import('./dubuque/terrain.js'),
  duluth: () => import('./duluth/terrain.js'),
  fargo: () => import('./fargo/terrain.js'),
  indianapolis: () => import('./indianapolis/terrain.js'),
  marquette: () => import('./marquette/terrain.js'),
  milwaukee: () => import('./milwaukee/terrain.js'),
  omaha: () => import('./omaha/terrain.js'),
  stlouis: () => import('./stlouis/terrain.js'),
  wichita: () => import('./wichita/terrain.js'),
};
