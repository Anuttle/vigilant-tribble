#!/usr/bin/env python3
"""Turn a real place into a voxel map for Lifelines.

    pip install -r tools/gis/requirements.txt
    python3 tools/gis/build_map.py tools/gis/places/duluth.json [--preview out.png]

Downloads (once; cached in tools/gis/cache) bare-earth elevation from the USGS
3D Elevation Program and buildings, streets, water and land use from Overture
Maps, then writes src/maps/<id>/: `index.js` (places, streets, credits: small,
used by the simulation) and `terrain.js` (the block grid: only the 3D view
loads it). One block is one metre. The grid is turned to line up with the
local streets, so most walls run straight along the blocks.

Everything specific to a place lives in its JSON file; see duluth.json.
"""
import argparse, base64, json, math, subprocess, sys, urllib.parse, urllib.request, zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from shapely.geometry import LineString, Point, shape
from shapely import transform
from shapely.ops import substring

ROOT = Path(__file__).resolve().parents[2]
TYPES = ['building', 'segment', 'connector', 'water', 'land', 'land_use', 'infrastructure']

# Surface codes, shared with src/ui/three/voxelTerrain.js
WATER, GRASS, ROAD, PAVED, SAND, ROCK, PARKING, FOREST, RAIL, PATH = range(10)
POND = 11  # water above the main water level (10 is a crater, made in play)
GROUND_OFFSET = 8  # stored height = blocks above the water + 8
ROAD_WIDTH = dict(motorway=11, trunk=11, primary=12, secondary=11, tertiary=10, residential=9, unclassified=8,
                  living_street=7, service=5, pedestrian=6, footway=2.4, cycleway=3, path=2, steps=2.4, track=3)
WALKABLE = set(ROAD_WIDTH) - {'motorway', 'trunk'}


class Frame:
    """Longitude/latitude <-> grid metres, turned by `bearing` degrees."""

    def __init__(self, lon, lat, width, depth, bearing):
        self.lon, self.lat, self.w, self.d = lon, lat, width, depth
        self.kx = 111412.84 * math.cos(math.radians(lat)) - 93.5 * math.cos(3 * math.radians(lat))
        self.ky = 111132.92 - 559.82 * math.cos(2 * math.radians(lat))
        self.turn(bearing)

    def turn(self, bearing):
        self.bearing = bearing
        self.c, self.s = math.cos(math.radians(bearing)), math.sin(math.radians(bearing))

    def grid(self, lon, lat):
        """x grows to the right, y grows down the map (away from `bearing`)."""
        e, n = (np.asarray(lon) - self.lon) * self.kx, (np.asarray(lat) - self.lat) * self.ky
        return e * self.c - n * self.s + self.w / 2, -(e * self.s + n * self.c) + self.d / 2

    def lonlat(self, x, y):
        a, b = np.asarray(x) - self.w / 2, -(np.asarray(y) - self.d / 2)
        return self.lon + (a * self.c + b * self.s) / self.kx, self.lat + (-a * self.s + b * self.c) / self.ky

    def bbox(self, margin=60):
        r = math.hypot(self.w, self.d) / 2 + margin
        return self.lon - r / self.kx, self.lat - r / self.ky, self.lon + r / self.kx, self.lat + r / self.ky


def fetch(cfg, frame, cache):
    cache.mkdir(parents=True, exist_ok=True)
    box = frame.bbox()
    # A changed centre or size needs new downloads.
    stamp = cache / 'box.json'
    if not stamp.exists() or json.loads(stamp.read_text()) != [round(v, 6) for v in box]:
        for old in cache.iterdir():
            old.unlink()
        stamp.write_text(json.dumps([round(v, 6) for v in box]))

    def overture(kind):
        out = cache / f'{kind}.geojson'
        if not out.exists():
            subprocess.run(['overturemaps', 'download', '--bbox=' + ','.join(f'{v:.6f}' for v in box), '-f', 'geojson',
                            f'--type={kind}', '-o', str(out)], check=True, capture_output=True, timeout=300)

    def elevation():
        out = cache / 'dem.tif'
        if out.exists():
            return
        # Pixels must be square in degrees, or the server silently returns a bigger area.
        step = max(1 / frame.ky, (box[2] - box[0]) / 4000, (box[3] - box[1]) / 4000)
        w, h = round((box[2] - box[0]) / step), round((box[3] - box[1]) / step)
        q = urllib.parse.urlencode(dict(bbox=','.join(map(str, box)), bboxSR=4326, imageSR=4326, size=f'{w},{h}', format='tiff',
                                        pixelType='F32', interpolation='RSP_BilinearInterpolation', f='image'))
        url = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage?' + q
        out.write_bytes(urllib.request.urlopen(url, timeout=180).read())
        (cache / 'dem.json').write_text(json.dumps(box))

    with ThreadPoolExecutor(5) as pool:
        for job in [pool.submit(elevation)] + [pool.submit(overture, k) for k in TYPES]:
            job.result()


def street_bearing(segments, frame):
    """The direction most street length runs in, folded into one quarter turn."""
    x = y = 0
    for f in segments:
        if f['properties'].get('class') not in ('residential', 'secondary', 'tertiary', 'primary'):
            continue
        pts = np.array(f['geometry']['coordinates'])
        d = np.diff(np.stack([pts[:, 0] * frame.kx, pts[:, 1] * frame.ky], 1), axis=0)
        n, a = np.hypot(*d.T), np.arctan2(d[:, 0], d[:, 1])
        x += (n * np.cos(4 * a)).sum()
        y += (n * np.sin(4 * a)).sum()
    return math.degrees(math.atan2(y, x) / 4) % 90


class Builder:
    def __init__(self, cfg, cache):
        self.cfg = cfg
        lon, lat = cfg['center'][1], cfg['center'][0]
        self.w, self.d = cfg['size']
        self.f = Frame(lon, lat, self.w, self.d, 0)
        fetch(cfg, self.f, cache)
        self.data = {k: json.loads((cache / f'{k}.geojson').read_text())['features'] for k in TYPES}
        # `up` is the rough compass direction the top of the map should face.
        base = street_bearing(self.data['segment'], self.f)
        up = cfg.get('up', 0)
        self.f.turn(min((base + 90 * i for i in range(4)), key=lambda b: abs((b - up + 180) % 360 - 180)))
        self.cache = cache
        self.rng = np.random.default_rng(zlib.crc32(cfg['id'].encode()))

    def geom(self, feature):
        return transform(shape(feature["geometry"]), lambda c: np.stack(self.f.grid(c[:, 0], c[:, 1]), 1))

    def mask(self, geoms, width=0):
        img = Image.new('L', (self.w, self.d))
        draw = ImageDraw.Draw(img)
        for g in geoms:
            if width:
                g = g.buffer(width / 2, cap_style=2, join_style=1)
            for p in getattr(g, 'geoms', [g]):
                if p.geom_type != 'Polygon' or p.is_empty:
                    continue
                draw.polygon([(x - 0.5, y - 0.5) for x, y in p.exterior.coords], fill=1)
                for hole in p.interiors:
                    draw.polygon([(x - 0.5, y - 0.5) for x, y in hole.coords], fill=0)
        return np.array(img, bool)

    def features(self, kind, **want):
        for f in self.data[kind]:
            if all(f['properties'].get(k) in v for k, v in want.items()):
                yield f

    # ---- layers

    def build(self):
        self.elevation()
        self.surfaces()
        self.streets()
        self.buildings()
        if self.cfg.get('wildBlock'):
            self.coarsen(self.cfg['wildBlock'])
        self.graph()
        self.trees()
        self.places()

    def elevation(self):
        dem = np.array(Image.open(self.cache / 'dem.tif'))
        x0, y0, x1, y1 = json.loads((self.cache / 'dem.json').read_text())
        gx, gy = np.meshgrid(np.arange(self.w) + 0.5, np.arange(self.d) + 0.5)
        lon, lat = self.f.lonlat(gx, gy)
        i = np.clip((lon - x0) / (x1 - x0) * dem.shape[1], 0, dem.shape[1] - 1).astype(int)
        j = np.clip((y1 - lat) / (y1 - y0) * dem.shape[0], 0, dem.shape[0] - 1).astype(int)
        height = dem[j, i]
        # The level of the biggest body of water in view, unless the settings say.
        water = [self.geom(f) for f in self.data['water'] if 'Polygon' in f['geometry']['type']]
        found = [height[m] for m in (self.mask([g]) for g in sorted(water, key=lambda g: -g.area)[:4]) if m.sum() > 4000]
        self.level = self.cfg.get('waterLevel') or float(np.median(found[0]) if found else np.percentile(height, 1) - 1)
        self.height = height - self.level

    def surfaces(self):
        g = self.geom
        water = self.mask(g(f) for f in self.data['water'] if 'Polygon' in f['geometry']['type'])
        piers = [g(f) for f in self.features('infrastructure', subtype=['pier', 'water'])]
        solid = self.mask([p for p in piers if 'Polygon' in p.geom_type]) | self.mask([p for p in piers if 'Line' in p.geom_type], 4)
        # Shorelines in the two sources differ a little; anything at water level is water.
        self.check_alignment(water)
        self.water = ((water & (self.height < 1.2)) | ((self.height < 0.35) & (blur(water, 12) > 0.001))) & ~solid
        # Built-up blocks are paved unless something says otherwise.
        built = self.mask(g(f) for f in self.data['building'] if 'Polygon' in f['geometry']['type']).astype(np.float32)
        s = np.full((self.d, self.w), GRASS, np.uint8)
        s[blur(built, 28) > 0.27] = PAVED

        def paint(code, geoms, width=0):
            s[self.mask(geoms, width)] = code

        paint(PAVED, [g(f) for f in self.features('land_use', subtype=['pedestrian'])])
        paint(GRASS, [g(f) for f in self.features('land_use', subtype=['park', 'managed', 'recreation', 'horticulture', 'golf', 'cemetery'])])
        paint(FOREST, [g(f) for f in self.features('land', subtype=['forest', 'shrub'])])
        paint(SAND, [g(f) for f in self.features('land', subtype=['sand'])])
        paint(ROCK, [g(f) for f in self.features('land', subtype=['rock', 'reef'])])
        paint(PARKING, [x for x in (g(f) for f in self.features('infrastructure', **{'class': ['parking']})) if 'Polygon' in x.geom_type])
        s[solid] = PAVED
        # Tiny islets are bare rock.
        labels, sizes = islands(~self.water)
        s[(labels > 0) & (sizes[labels] < 3000)] = ROCK
        # Steep bare ground reads as rock.
        gy, gx = np.gradient(blur(self.height, 2))
        s[(np.hypot(gx, gy) > 0.85) & (s == GRASS)] = ROCK
        s[self.water] = WATER
        self.surface = s
        self.ground = np.where(self.water, -3, np.maximum(1, np.round(self.height))).astype(int)
        # Ponds and pools that sit above the main water level: flat, at their own height.
        for f in self.data['water']:
            if 'Polygon' in f['geometry']['type']:
                m = self.mask([g(f)]) & ~self.water
                if 30 < m.sum() and np.median(self.height[m]) > 1.5 and m.sum() > 0.8 * self.mask([g(f)]).sum():
                    self.surface[m] = POND
                    self.ground[m] = max(1, int(np.percentile(self.ground[m], 20)))

    def check_alignment(self, water):
        """Stop if the mapped shoreline and the low ground disagree: a sign the two sources are offset."""
        low = self.height < 0.35
        # Lakes that sit higher up (see `POND`) say nothing about this shoreline.
        for f in self.data['water']:
            if 'Polygon' in f['geometry']['type']:
                m = self.mask([self.geom(f)])
                if m.any() and np.median(self.height[m]) > 1.5:
                    water = water & ~m
        if water.mean() < 0.02:
            return
        overlap = (water & low).sum() / (water | low).sum()
        print(f'Shoreline agreement between maps and elevation: {overlap:.0%}')
        if overlap < self.cfg.get('minShoreAgreement', 0.85):
            sys.exit('Elevation and map data do not line up (or "waterLevel" is wrong).')

    def streets(self):
        self.deck = np.zeros((self.d, self.w), int)
        self.piers = []
        self.lift = None
        lift = self.cfg.get('liftBridge')
        order = ['rail', 'path', 'steps', 'footway', 'cycleway', 'track', 'service', 'pedestrian', 'living_street', 'unclassified', 'residential',
                 'tertiary', 'secondary', 'primary', 'trunk', 'motorway']
        parts = {k: [] for k in order}
        spans = []
        for f in self.data['segment']:
            p = f['properties']
            line = self.geom(f)
            cls = 'rail' if p.get('subtype') == 'rail' else p.get('class')
            if cls not in parts or line.length < 1:
                continue
            cuts = []
            for flag in (p.get('road_flags') or []) + (p.get('rail_flags') or []):
                a, b = flag.get('between') or [0, 1]
                if 'is_bridge' in flag['values']:
                    cuts.append((a, b, 'bridge'))
                elif 'is_tunnel' in flag['values'] or 'is_covered' in flag['values']:
                    cuts.append((a, b, 'tunnel'))
            at = 0
            for a, b, kind in sorted(cuts) + [(1, 1, None)]:
                if a > at:
                    parts[cls].append(substring(line, at, a, normalized=True))
                if kind == 'bridge':
                    spans.append((substring(line, a, b, normalized=True), cls))
                at = max(at, b)
        for cls in order:
            code = RAIL if cls == 'rail' else PATH if cls in ('path', 'footway', 'cycleway', 'steps', 'track') else PAVED if cls == 'pedestrian' else ROAD
            m = self.mask(parts[cls], ROAD_WIDTH.get(cls, 3.4)) & ~self.water & (self.surface != POND)
            if code == PATH:
                m &= self.surface != ROAD
            self.surface[m] = code
        # Bridges: a level or sloping deck between solid ground at each end.
        for line, cls in spans:
            if line.length < 6:
                continue
            ends = [self.solid_near(line.interpolate(t, normalized=True)) for t in (0, 1)]
            # A bridge that leaves the map stays level to the edge.
            ends = [h if h is not None else next((e for e in ends if e is not None), 1) for h in ends]
            m = self.mask([line], ROAD_WIDTH.get(cls, 3.4))
            if lift and lift_match(line, self.f.grid(lift['at'][1], lift['at'][0])):
                a, b = line.interpolate(0, normalized=True), line.interpolate(1, normalized=True)
                self.lift = dict(from_=[round(a.x, 1), round(a.y, 1)], to=[round(b.x, 1), round(b.y, 1)], deck=max(ends + [5]), width=max(ROAD_WIDTH.get(cls, 11), self.lift['width'] if self.lift else 0), name=lift['name'])
                ends = [self.lift['deck']] * 2
            cells = []
            for y, x in zip(*np.nonzero(m)):
                t = line.project(Point(x + 0.5, y + 0.5)) / line.length
                h = round(ends[0] + (ends[1] - ends[0]) * t)
                if h >= self.ground[y, x] + 3:
                    cells.append((y, x, h))
                elif not self.water[y, x]:
                    self.surface[y, x] = ROAD
            # Where the ground data already holds the road up, a few raised edge cells aren't a bridge.
            if len(cells) > 0.4 * m.sum():
                for y, x, h in cells:
                    self.deck[y, x] = max(self.deck[y, x], h)
                if not (self.lift and ends == [self.lift['deck']] * 2 and lift_match(line, self.f.grid(lift['at'][1], lift['at'][0]))):
                    self.stand(line, ROAD_WIDTH.get(cls, 3.4))

    def stand(self, line, width):
        """Piers under a long bridge, wherever they don't block a road below."""
        gap = 26 if line.length < 200 else 60
        for s in np.arange(gap / 2, line.length, gap):
            p, q = line.interpolate(s), line.interpolate(min(line.length, s + 1))
            n = math.hypot(q.x - p.x, q.y - p.y) or 1
            for side in ((-1, 1) if width > 7 else (0,)):
                off = side * (width / 2 - 1.5)
                x, y = int(p.x - (q.y - p.y) / n * off), int(p.y + (q.x - p.x) / n * off)
                if 1 < x < self.w - 2 and 1 < y < self.d - 2 and self.deck[y, x] > self.ground[y, x] + 2 and self.surface[y, x] not in (ROAD, RAIL):
                    self.piers.append([x, y, int(self.deck[y, x])])

    def solid_near(self, p, r=5):
        x, y = int(p.x), int(p.y)
        if not (0 <= x < self.w and 0 <= y < self.d):
            return None
        box = self.ground[max(0, y - r):max(0, y + r + 1), max(0, x - r):max(0, x + r + 1)]
        return int(np.percentile(box, 80)) if box.size else 1

    def buildings(self):
        self.bid = np.zeros((self.d, self.w), np.uint16)
        self.blds = [None]
        heights = self.cfg.get('heights', {})
        skip = {m['building'] for m in self.cfg.get('landmarks', []) if 'building' in m} | set(self.cfg.get('skip', []))
        for f in self.data['building']:
            p = f['properties']
            g = self.geom(f)
            if p.get('is_underground') or 'Polygon' not in g.geom_type or ((p.get('names') or {}).get('primary')) in skip:
                continue
            m = self.mask([g]) & (self.bid == 0)
            n = int(m.sum())
            if n < 14:
                continue
            name = ((p.get('names') or {}).get('primary')) or ''
            cls = p.get('class') or ''
            h = heights.get(name) or p.get('height') or (p.get('num_floors') or 0) * 3.5
            if not h:
                h = {'house': 7, 'garage': 3, 'shed': 3, 'roof': 4, 'shelter': 3, 'parking': 12, 'apartments': 11}.get(cls) or min(14, 4 + math.sqrt(n) / 5)
            base = int(np.clip(np.percentile(self.ground[m], 30), 1, 240))
            top = int(max(base + 3, round(base + h)))
            top = max(top, int(self.ground[m].max()) + 2)
            style = {'church': 5, 'parking': 6, 'garage': 7, 'shed': 7, 'industrial': 7, 'roof': 7, 'house': 8, 'detached': 8}.get(cls)
            if style is None:
                style = 4 if h > 38 else int(self.rng.choice([0, 1, 2, 3], p=[0.42, 0.22, 0.22, 0.14])) if n > 180 or h > 9 else 8
            self.bid[m] = len(self.blds)
            self.blds.append(dict(base=base, top=top, style=style, n=n, name=name, cls=cls, c=(g.centroid.x, g.centroid.y), g=g))
            self.surface[m] = np.where(self.surface[m] == WATER, WATER, PAVED)

    def coarsen(self, n):
        """Steep towns only: n-metre blocks on slopes with no street or building near, for far less to draw."""
        used = (self.bid > 0) | (self.deck > 0) | np.isin(self.surface, (WATER, POND, ROAD, RAIL, PARKING, PATH))
        d, w = self.d // n * n, self.w // n * n
        cells = self.ground[:d, :w].reshape(d // n, n, w // n, n)
        level = np.maximum(1, np.round(cells.mean(axis=(1, 3)) / 2) * 2).astype(int)
        near = blur(used, 10) > 0.001
        wild = ~near[:d, :w].reshape(d // n, n, w // n, n).any(axis=(1, 3))
        big = lambda a: a.repeat(n, 0).repeat(n, 1)
        self.ground[:d, :w] = np.where(big(wild), big(level), self.ground[:d, :w])

    # ---- people's routes

    def walls(self, line):
        """Metres of a line that run through buildings."""
        if line is None:
            return 0
        n = 0
        for s in np.arange(0, line.length, 1):
            p = line.interpolate(s)
            if 0 <= p.x < self.w and 0 <= p.y < self.d and self.bid[int(p.y), int(p.x)]:
                n += 1
        return n

    def approach(self, x, y):
        """Distance to the nearest street corner, and metres of wall in the way."""
        d = np.hypot(self.node_arr[:, 0] - x, self.node_arr[:, 1] - y)
        i = int(d.argmin())
        return float(d[i]), self.walls(LineString([(x, y), self.nodes[i]]))

    def graph(self):
        """Streets and footpaths as nodes and bent edges, largest connected part only."""
        where = {f['id']: self.geom(f) for f in self.data['connector']}
        nodes, edges = {}, []

        def node(p):
            k = (round(p.x), round(p.y))
            return nodes.setdefault(k, len(nodes))

        for f in self.features('segment', subtype=['road']):
            p = f['properties']
            if p.get('class') not in WALKABLE:
                continue
            line = self.geom(f)
            stops = sorted({c['at'] for c in p.get('connectors') or [] if c['connector_id'] in where} | {0, 1})
            for a, b in zip(stops, stops[1:]):
                part = substring(line, a, b, normalized=True)
                pts = list(part.simplify(1.2).coords) if part.length > 1 else []
                # Skyways and drawing slips would send people through walls.
                if self.walls(LineString(pts) if len(pts) > 1 else None) > 3:
                    continue
                if len(pts) > 1 and all(2 < x < self.w - 2 and 2 < y < self.d - 2 for x, y in pts):
                    edges.append((node(Point(pts[0])), node(Point(pts[-1])), pts[1:-1], part.length))
        parent = list(range(len(nodes)))

        def root(i):
            while parent[i] != i:
                parent[i] = parent[parent[i]]
                i = parent[i]
            return i

        for a, b, *_ in edges:
            parent[root(a)] = root(b)
        sizes = {}
        for i in range(len(nodes)):
            sizes[root(i)] = sizes.get(root(i), 0) + 1
        main = max(sizes, key=sizes.get)
        keep, spots = {}, list(nodes)
        self.nodes, self.edges = [], []
        for a, b, mid, n in edges:
            if root(a) != main or a == b:
                continue
            for i in (a, b):
                if i not in keep:
                    keep[i] = len(self.nodes)
                    self.nodes.append(spots[i])
            self.edges.append([keep[a], keep[b], [round(v) for p in mid for v in p]])
        self.node_arr = np.array(self.nodes)

    def trees(self):
        out = [(g.x, g.y) for g in (self.geom(f) for f in self.features('land', subtype=['tree'])) if g.geom_type == 'Point']
        for f in self.features('land', **{'class': ['tree_row']}):
            line = self.geom(f)
            out += [(p.x, p.y) for p in (line.interpolate(s) for s in np.arange(0, line.length, 7))]
        for code, share in ((FOREST, 0.022), (GRASS, 0.0028)):
            ys, xs = np.nonzero(self.surface == code)
            pick = self.rng.random(len(xs)) < share
            out += list(zip(xs[pick] + 0.5, ys[pick] + 0.5))
        self.tree = [(x, y) for x, y in out if 1 <= x < self.w - 1 and 1 <= y < self.d - 1 and self.bid[int(y), int(x)] == 0
                     and self.deck[int(y), int(x)] == 0 and self.surface[int(y), int(x)] not in (WATER, ROAD, RAIL)]

    # ---- where the characters live and work

    def places(self):
        cfg = self.cfg
        self.taken = np.zeros((self.d, self.w), bool)
        self.pads = []
        self.out_places, self.structures = {}, {}
        used = set()
        for role, spec in cfg['places'].items():
            if 'building' in spec or 'near' in spec:
                i = self.find_building(spec, used)
                used.add(i)
                self.out_places[role] = dict(name=spec['name'], **self.structure(i))
        for role, spec in cfg['places'].items():
            if 'open' in spec:
                x, y = self.f.grid(spec['open'][1], spec['open'][0])
                pad = self.pad(float(x), float(y), spec.get('radius', 9), spec.get('reach', 160))
                if not pad:
                    sys.exit(f'No open ground for "{role}" near {spec["open"]}')
                self.out_places[role] = dict(name=spec['name'], x=pad[0], y=pad[1])
        core = cfg.get('homes', {})
        cx, cy = self.f.grid(core['center'][1], core['center'][0]) if 'center' in core else (self.w / 2, self.d / 2)
        homes = []
        for i, b in enumerate(self.blds):
            if not b or i in used or b['name'] and b['cls'] not in ('apartments', 'residential') or b['cls'] in ('garage', 'parking', 'roof', 'shed', 'church', 'hospital', 'office', 'hotel', 'retail', 'industrial', 'commercial'):
                continue
            far = math.hypot(b['c'][0] - cx, b['c'][1] - cy)
            if 60 < b['n'] < core.get('maxArea', 700) and b['top'] - b['base'] < core.get('maxHeight', 20) and far < core.get('reach', 420):
                homes.append((far, i))
        self.homes = []
        for _, i in sorted(homes):
            s = self.structure(i)
            door = s['structure']['door']
            if self.bid[int(door[1]), int(door[0])]:
                continue  # walled in on every side
            if self.approach(*door)[1] <= 2 and all(math.hypot(s['x'] - o['x'], s['y'] - o['y']) > 16 for o in self.homes):
                self.homes.append(s)
        self.homes = self.homes[:70]
        self.lots = []
        for _ in range(4000):
            if len(self.lots) >= 26:
                break
            a, r = self.rng.random() * math.tau, core.get('reach', 420) * math.sqrt(self.rng.random())
            x, y = cx + math.cos(a) * r, cy + math.sin(a) * r
            if self.approach(x, y)[1] > 2:
                continue
            pad = self.pad(x, y, 8, 0)
            if pad:
                self.lots.append(list(pad))
        self.tree = [(x, y) for x, y in self.tree if not self.taken[int(y), int(x)]]

    def find_building(self, spec, used):
        if 'building' in spec:
            hits = [i for i, b in enumerate(self.blds) if b and b['name'] == spec['building']]
            if hits:
                return max(hits, key=lambda i: self.blds[i]['n'])
            sys.exit(f'No building called "{spec["building"]}"')
        x, y = self.f.grid(spec['near'][1], spec['near'][0])
        area = spec.get('minArea', 150)

        def cost(i):
            # Close, big enough, and preferably a building with no name of its own.
            b = self.blds[i]
            return math.hypot(b['c'][0] - x, b['c'][1] - y) + max(0, area - b['n']) * 0.4 + (90 if b['name'] else 0)

        no = ('church', 'cathedral', 'chapel', 'garage', 'parking', 'shed', 'roof', 'stadium', 'house')
        return min((i for i, b in enumerate(self.blds) if b and i not in used and b['cls'] not in no and b['n'] > 90), key=cost)

    def structure(self, i):
        """Where a real building stands and where its front door is: facing the nearest street."""
        b = self.blds[i]
        ring = (b['g'] if b['g'].geom_type == 'Polygon' else max(b['g'].geoms, key=lambda p: p.area)).exterior
        best = None
        for s in np.arange(0, ring.length, 1.5):
            p, q = ring.interpolate(s), ring.interpolate(s + 0.4)
            dx, dy = q.x - p.x, q.y - p.y
            n = math.hypot(dx, dy) or 1
            for sign in (1, -1):
                ox, oy = round(p.x - dy / n * sign * 1.7, 1), round(p.y + dx / n * sign * 1.7, 1)
                if not (1 <= ox < self.w - 1 and 1 <= oy < self.d - 1) or self.bid[int(oy), int(ox)] or self.surface[int(oy), int(ox)] in (WATER, POND):
                    continue
                d, walls = self.approach(ox, oy)
                score = d + walls * 25 + abs(self.ground[int(oy), int(ox)] - b['base']) * 3
                if best is None or score < best[0]:
                    best = (score, ox, oy)
        door = best[1:] if best else b['c']
        return dict(x=round(b['c'][0]), y=round(b['c'][1]), structure=dict(id=i, door=[round(v, 1) for v in door], top=b['top'], base=b['base']))

    def pad(self, x, y, r, reach):
        """Level, empty ground near (x, y): flattened and reserved. None if there isn't any."""
        blocked = (self.bid > 0) | (self.deck > 0) | self.taken | np.isin(self.surface, (WATER, ROAD, RAIL, POND))
        best = None
        for oy in range(-reach, reach + 1, 4):
            for ox in range(-reach, reach + 1, 4):
                cx, cy = int(x + ox), int(y + oy)
                if cx - r < 3 or cy - r < 3 or cx + r >= self.w - 3 or cy + r >= self.d - 3 or blocked[cy - r:cy + r + 1, cx - r:cx + r + 1].any():
                    continue
                g = self.ground[cy - r:cy + r + 1, cx - r:cx + r + 1]
                slope = int(g.max() - g.min())
                if slope > 7:
                    continue
                score = math.hypot(ox, oy) + slope * 8
                if best is None or score < best[0]:
                    best = (score, cx, cy, int(np.median(g)))
        if not best:
            return None
        _, cx, cy, level = best
        box = np.s_[cy - r:cy + r + 1, cx - r:cx + r + 1]
        self.ground[box] = level
        self.surface[box] = np.where(np.isin(self.surface[box], (PARKING, FOREST)), GRASS, self.surface[box])
        self.taken[box] = True
        return cx, cy

    def landmarks(self):
        """Things that aren't buildings: arches, cable railways, boats. Ends in grid metres."""
        out = []
        for m in self.cfg.get('landmarks', []):
            if 'building' in m:
                g = next(self.geom(f) for f in self.data['building'] if ((f['properties'].get('names') or {}).get('primary')) == m['building'])
                c = g.centroid
                far = max(g.exterior.coords, key=lambda p: math.hypot(p[0] - c.x, p[1] - c.y))
                ends = [(c.x * 2 - far[0], c.y * 2 - far[1]), far]
            else:
                ends = [tuple(map(float, self.f.grid(lon, lat))) for lat, lon in (m['from'], m['to'])]
            level = [int(self.ground[min(self.d - 1, max(0, int(y))), min(self.w - 1, max(0, int(x)))]) for x, y in ends]
            keep = {k: v for k, v in m.items() if k not in ('building', 'from', 'to')}
            out.append(dict(keep, **{'from': [round(v, 1) for v in ends[0]], 'to': [round(v, 1) for v in ends[1]], 'level': level}))
        return out

    # ---- output

    def write(self, out):
        out.mkdir(parents=True, exist_ok=True)
        cfg = self.cfg
        # The game's map units have 50,50 at the middle; grid cell -> map unit is a shift.
        dx, dy = 50 - self.w / 2, 50 - self.d / 2

        def shift(p):
            p = dict(p, x=p['x'] + dx, y=p['y'] + dy)
            if 'structure' in p:
                s = p['structure']
                p['structure'] = dict(s, door=[round(s['door'][0] + dx, 1), round(s['door'][1] + dy, 1)])
            return p

        meta = dict(
            id=cfg['id'], name=cfg['name'], region=cfg['region'], blurb=cfg['blurb'], width=self.w, depth=self.d, center=cfg['center'],
            bearing=round(self.f.bearing, 2), waterLevelMetres=round(self.level, 2),
            credits=['© OpenStreetMap contributors, Overture Maps Foundation (ODbL)', 'Building footprints: Microsoft, OpenStreetMap', 'Elevation: U.S. Geological Survey 3D Elevation Program'],
            places={k: shift(v) for k, v in self.out_places.items()}, homes=[shift(h) for h in self.homes],
            lots=[[x + dx, y + dy] for x, y in self.lots])
        (out / 'index.js').write_text('// Made by tools/gis/build_map.py from tools/gis/places/%s.json. Do not edit.\nexport const map = %s;\n' % (cfg['id'], json.dumps(meta, ensure_ascii=False, separators=(',', ':'))))

        def pack(a):
            return base64.b64encode(zlib.compress(a.tobytes(), 9)).decode()

        # Heights compress far better as differences from the block to the left.
        g = (np.clip(self.ground, -GROUND_OFFSET, 247) + GROUND_OFFSET).astype(np.uint8)
        delta = np.diff(g, axis=1, prepend=np.uint8(0)).astype(np.uint8)
        blds = np.array([[0, 0, 0]] + [[b['base'], b['top'], b['style']] for b in self.blds[1:]], '<u2')
        lift = self.lift and {('from' if k == 'from_' else k): v for k, v in self.lift.items()}
        marks = self.landmarks()
        for m in marks:
            # Room around cable railways and the feet of arches.
            line, feet = LineString([m['from'], m['to']]), [Point(m['from']), Point(m['to'])]
            self.tree = [t for t in self.tree if (line.distance(Point(t)) > 9 if m['kind'] == 'funicular' else min(f.distance(Point(t)) for f in feet) > 14)]
        # A suspended deck hangs from its cables: no legs under it.
        for m in marks:
            if m['kind'] == 'suspension':
                span = LineString([m['from'], m['to']])
                self.piers = [p for p in self.piers if span.distance(Point(p[0], p[1])) > 14]
        tree = np.array([[round(x * 8), round(y * 8)] for x, y in self.tree], '<u2')
        body = dict(ground=pack(delta), surface=pack(self.surface), building=pack(self.bid.astype('<u2')), deck=pack(self.deck.astype(np.uint8)), buildings=pack(blds), trees=pack(tree))
        extras = dict(piers=self.piers, landmarks=marks, domes=[i for i, b in enumerate(self.blds) if b and b['name'] in cfg.get('domes', [])],
                      towers=[[i, cfg['towers'][b['name']]] for i, b in enumerate(self.blds) if b and b['name'] in cfg.get('towers', {})])
        streets = dict(nodes=[v for p in self.nodes for v in p], edges=self.edges)
        (out / 'terrain.js').write_text('// Made by tools/gis/build_map.py. Do not edit.\nexport const lift = %s;\nexport const extras = %s;\nexport const streets = %s;\nexport const layers = %s;\n' % (
            json.dumps(lift), json.dumps(extras, separators=(',', ':')), json.dumps(streets, separators=(',', ':')), json.dumps(body, separators=(',\n', ':'))))
        for name in ('index.js', 'terrain.js'):
            print(f'{out / name}: {(out / name).stat().st_size // 1024} KB')

    @staticmethod
    def register(maps):
        """List every built map, so a new town needs no code."""
        ids = sorted(p.parent.name for p in maps.glob('*/index.js') if (p.parent / 'terrain.js').exists())
        (maps / 'registry.js').write_text('// Made by tools/gis/build_map.py. Do not edit.\n' + ''.join(f"import {{ map as {i} }} from './{i}/index.js';\n" for i in ids)
                                         + '\nexport const MAPS = { %s };\n\nexport const TERRAIN = {\n%s};\n' % (', '.join(ids), ''.join(f"  {i}: () => import('./{i}/terrain.js'),\n" for i in ids)))

    def preview(self, path):
        colors = np.array([[70, 130, 180], [120, 170, 90], [90, 90, 95], [185, 180, 170], [225, 205, 150], [140, 135, 130], [120, 120, 125], [60, 120, 60], [120, 100, 80], [205, 190, 160], [0, 0, 0], [90, 150, 190]], np.uint8)
        img = colors[self.surface].astype(float)
        gy, gx = np.gradient(blur(self.ground.astype(np.float32), 2))
        img *= np.clip(1 - gx * 0.4 - gy * 0.25, 0.55, 1.3)[..., None]
        img[self.bid > 0] = [190, 90, 70]
        img[self.deck > 0] = [240, 240, 90]
        im = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
        d = ImageDraw.Draw(im)
        for x, y in self.tree:
            d.point((x, y), fill=(20, 80, 30))
        for h in self.homes:
            d.ellipse((h['x'] - 3, h['y'] - 3, h['x'] + 3, h['y'] + 3), fill='white')
        for x, y in self.lots:
            d.rectangle((x - 7, y - 7, x + 7, y + 7), outline='magenta')
        for k, p in self.out_places.items():
            d.ellipse((p['x'] - 5, p['y'] - 5, p['x'] + 5, p['y'] + 5), fill='cyan')
            d.text((p['x'] + 6, p['y'] - 5), k, fill='black')
        im.save(path)


def islands(land):
    """Label separate pieces of land; returns labels and the size of each."""
    from scipy import ndimage
    labels, _ = ndimage.label(land)
    return labels, np.bincount(labels.ravel())


def blur(a, r):
    """Box blur by running sums."""
    a = np.pad(np.asarray(a, np.float64), r, mode='edge')
    for axis in (0, 1):
        c = np.cumsum(np.insert(a, 0, 0, axis=axis), axis=axis)
        n = 2 * r + 1
        a = (np.take(c, range(n, c.shape[axis]), axis=axis) - np.take(c, range(0, c.shape[axis] - n), axis=axis)) / n
    return a


def lift_match(line, at):
    return line.length > 60 and line.distance(Point(*map(float, at))) < 25


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('place')
    ap.add_argument('--preview')
    args = ap.parse_args()
    cfg = json.loads(Path(args.place).read_text())
    b = Builder(cfg, ROOT / 'tools/gis/cache' / cfg['id'])
    b.build()
    print(f'{cfg["name"]}: {b.w}x{b.d} m, turned {b.f.bearing:.1f}°, {len(b.blds) - 1} buildings, {len(b.nodes)} street nodes, {len(b.tree)} trees, '
          f'{len(b.homes)} homes, {len(b.lots)} free lots, heights {b.ground.min()}..{b.ground.max()}, lift bridge: {bool(b.lift)}')
    b.write(ROOT / 'src/maps' / cfg['id'])
    b.register(ROOT / 'src/maps')
    if args.preview:
        b.preview(args.preview)
