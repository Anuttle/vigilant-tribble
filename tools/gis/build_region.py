#!/usr/bin/env python3
"""Build the region overview: the Midwest and all five Great Lakes as one miniature.

    python3 tools/gis/build_region.py [--preview out.png]

Writes src/maps/region/{index,data}.js. One block is 2 km across; heights are
exaggerated. Which towns can be visited is not stored here: the game places
every map in src/maps by its real coordinates (see src/maps/region.js, which
must use the same projection).
"""
import argparse, base64, io, json, math, urllib.parse, urllib.request, zipfile, zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import shapefile
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/gis/cache/region'
# US Census Bureau, Midwest Region.
STATES = ['Illinois', 'Indiana', 'Iowa', 'Kansas', 'Michigan', 'Minnesota', 'Missouri', 'Nebraska', 'North Dakota', 'Ohio', 'South Dakota', 'Wisconsin']
CELL, W, D = 2000, 1152, 816
X0, Y0 = -1_000_000, 900_000  # projected metres at the top left corner
PROJ = dict(lat1=38, lat2=47, lat0=42, lon0=-92, R=6370997)
CRS = '+proj=aea +lat_1={lat1} +lat_2={lat2} +lat_0={lat0} +lon_0={lon0} +R={R}'.format(**PROJ)
STEP = 40  # metres of height per block
# Codes shared with src/ui/three/regionView.js
WATER, FOREST, CROPS, GRASS, WETLAND, BARE, TOWN, ROAD, RAIL = range(9)

# Albers equal-area: every state keeps its true size.
fwd = Transformer.from_crs('+proj=longlat +R=%d' % PROJ['R'], CRS, always_xy=True)
NE = 'https://naturalearth.s3.amazonaws.com/10m_'


def get(name, url):
    out = CACHE / name
    if not out.exists():
        out.write_bytes(urllib.request.urlopen(url, timeout=180).read())
    return out


def grid(lon, lat):
    x, y = fwd.transform(lon, lat)
    return (np.asarray(x) - X0) / CELL, (Y0 - np.asarray(y)) / CELL


def cells(scale=1):
    gx, gy = np.meshgrid((np.arange(W * scale) + 0.5) / scale, (np.arange(D * scale) + 0.5) / scale)
    return fwd.transform(X0 + gx * CELL, Y0 - gy * CELL, direction='INVERSE')


def layer(kind, name):
    path = get(f'ne_10m_{name}.zip', f'{NE}{kind}/ne_10m_{name}.zip')
    z = zipfile.ZipFile(path)
    part = {e: io.BytesIO(z.read(next(n for n in z.namelist() if n.endswith(e)))) for e in ('.shp', '.dbf', '.shx')}
    return shapefile.Reader(shp=part['.shp'], dbf=part['.dbf'], shx=part['.shx'], encoding='utf-8', encodingErrors='replace')


def near(shape):
    if shape.shapeType == 0:
        return False
    x0, y0, x1, y1 = shape.bbox
    return x1 > -108 and x0 < -72 and y1 > 33 and y0 < 53


def rings(shape):
    pts, parts = np.array([p[:2] for p in shape.points]), list(shape.parts) + [len(shape.points)]
    for a, b in zip(parts, parts[1:]):
        yield list(zip(*grid(pts[a:b, 0], pts[a:b, 1])))


def draw(shapes, width=0, scale=1):
    img = Image.new('L', (W * scale, D * scale))
    d = ImageDraw.Draw(img)
    for s in shapes:
        for r in rings(s):
            r = [(x * scale, y * scale) for x, y in r]
            if width:
                d.line(r, fill=1, width=width)
            elif len(r) > 2:
                # Islands are rings wound the other way (the grid's y points down).
                area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:]))
                d.polygon(r, fill=int(area > 0))
    return np.array(img, bool)


def elevation():
    z = 7
    n = 2 ** z
    lon, lat = cells()
    tx = (lon + 180) / 360 * n
    ty = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    x0, x1, y0, y1 = int(tx.min()), int(tx.max()), int(ty.min()), int(ty.max())
    want = [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]
    with ThreadPoolExecutor(12) as pool:
        files = list(pool.map(lambda t: get(f'terrain-{z}-{t[0]}-{t[1]}.png', f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{t[0]}/{t[1]}.png'), want))
    big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    for (x, y), f in zip(want, files):
        a = np.asarray(Image.open(f).convert('RGB'), np.float32)
        big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    big = ndimage.uniform_filter(big, 3)
    return big[((ty - y0) * 256).astype(int), ((tx - x0) * 256).astype(int)]


def land_cover():
    """The most common National Land Cover class in each block (US only; 0 elsewhere)."""
    k = 4
    to_albers = Transformer.from_crs('EPSG:4326', 'EPSG:5070', always_xy=True)
    lon, lat = cells(k)
    x, y = to_albers.transform(lon, lat)
    res = CELL / k
    bx0, by0, bx1, by1 = math.floor(x.min() / res) * res, math.floor(y.min() / res) * res, math.ceil(x.max() / res) * res, math.ceil(y.max() / res) * res
    # In strips: the server limits image size.
    strips = 4
    h = int((by1 - by0) / res)
    cut = [round(h * i / strips) for i in range(strips + 1)]
    width = int((bx1 - bx0) / res)

    def strip(i):
        q = dict(service='WMS', version='1.1.1', request='GetMap', layers='NLCD_2021_Land_Cover_L48', styles='', srs='EPSG:5070', format='image/png', width=width, height=cut[i + 1] - cut[i],
                 bbox=f'{bx0},{by1 - cut[i + 1] * res},{bx1},{by1 - cut[i] * res}')
        return get(f'nlcd-{i}.png', 'https://www.mrlc.gov/geoserver/mrlc_display/wms?' + urllib.parse.urlencode(q))

    with ThreadPoolExecutor(4) as pool:
        img = np.concatenate([np.asarray(Image.open(f).convert('RGB'), np.int32) for f in pool.map(strip, range(strips))])
    key = (img[..., 0] << 16) | (img[..., 1] << 8) | img[..., 2]
    # Official NLCD colours -> class groups.
    legend = {0x466B9F: 1, 0xDEC5C5: 7, 0xD99282: 8, 0xEB0000: 8, 0xAB0000: 8, 0xB3AC9F: 6, 0x68AB5F: 2, 0x1C5F2C: 2, 0xB5C58F: 2, 0xCCB879: 4, 0xDFDFC2: 4, 0xDCD939: 3, 0xAB6C28: 3, 0xB8D9EB: 2, 0x6C9FB8: 5}
    # Servers differ by a few shades, so match each colour to the nearest in the legend.
    shades, at = np.unique(key, return_inverse=True)
    rgb = lambda v: np.array([v >> 16, v >> 8 & 255, v & 255]).T.astype(int)
    legend_rgb, groups = rgb(np.array(list(legend))), np.array(list(legend.values()))
    off = np.abs(rgb(shades)[:, None] - legend_rgb[None]).sum(2)
    table = np.where(off.min(1) < 30, groups[off.argmin(1)], 0).astype(np.uint8)
    codes = table[at].reshape(key.shape)
    print(f'Land cover colours recognised: {(codes > 0).sum() / max(1, (key != 0xFFFFFF).sum()):.0%}')
    s = codes[np.clip(((by1 - y) / res).astype(int), 0, h - 1), np.clip(((x - bx0) / res).astype(int), 0, width - 1)]
    counts = np.stack([(s == c).reshape(D, k, W, k).sum((1, 3)) for c in range(9)])
    return counts


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--preview')
    args = ap.parse_args()
    CACHE.mkdir(parents=True, exist_ok=True)
    height = elevation()
    cover = land_cover()

    # States: 1-12 ours, 20 other US states, 21 Canada, 0 open water.
    img = Image.new('L', (W, D))
    d = ImageDraw.Draw(img)
    centers = {}
    for rec in layer('cultural', 'admin_1_states_provinces_lakes').iterShapeRecords():
        if not near(rec.shape):
            continue
        name = rec.record['name']
        code = STATES.index(name) + 1 if name in STATES else 20 if rec.record['adm0_a3'] == 'USA' else 21
        for r in rings(rec.shape):
            if len(r) > 2:
                d.polygon(r, fill=code)
    state = np.array(img)
    lakes = [s for n in ('lakes', 'lakes_north_america') for s in layer('physical', n).iterShapes() if near(s)]
    water = draw(lakes)
    ours = (state > 0) & (state < 13)
    # Michigan's outline includes its water in some sources: water always wins.
    rivers = [r for n in ('rivers_lake_centerlines', 'rivers_north_america') for r in layer('physical', n).iterShapeRecords() if near(r.shape)]
    size = lambda r: r.record['scalerank']
    river = draw([r.shape for r in rivers if size(r) <= 10], 1)
    great = [r.shape for r in rivers if str(r.record['name']) in ('Mississippi', 'Missouri', 'Ohio')]
    river |= draw(great, 2)
    for i, name in enumerate(STATES):
        m = (state == i + 1) & ~water
        far = ndimage.distance_transform_edt(np.pad(m, 1))[1:-1, 1:-1]
        y, x = np.unravel_index((ndimage.uniform_filter(m.astype(np.float32), 61) + far / 1000).argmax(), m.shape)
        centers[name] = [int(x), int(y)]

    groups = cover[1:7].copy()  # water forest crops grass wetland bare
    groups[1] += (cover[2] * 0.2).astype(groups.dtype)
    best = groups[1:].argmax(0) + 1
    seen = groups[1:].sum(0) > 0
    # No US land cover north of the border: mostly forest, farmland in southern Ontario and Manitoba.
    lon, lat = cells()
    noise = ndimage.gaussian_filter(np.random.default_rng(7).random((D, W)), 5)
    noise = (noise - noise.mean()) / noise.std()
    guess = np.where(((lat < 44.6) & (lon > -84)) | ((lon < -96.5) & (noise > -0.8)), CROPS, FOREST)
    guess = np.where(noise > 1.4, GRASS, guess)
    surface = np.where(seen, best, guess).astype(np.uint8)
    # Tidy speckle, but keep real patterns.
    votes = np.stack([ndimage.uniform_filter((surface == c).astype(np.float32), 3) for c in range(6)])
    surface = votes.argmax(0).astype(np.uint8)
    lights = np.clip((cover[7] * 0.25 + cover[8]) / 16, 0, 1)
    urban = draw([s for s in layer('cultural', 'urban_areas').iterShapes() if near(s)])
    lights = np.where(seen, lights, urban * 0.6)
    surface[(lights > 0.42)] = TOWN

    roads = [r.shape for r in layer('cultural', 'roads').iterShapeRecords() if near(r.shape) and (r.record['level'] == 'Interstate' or r.record['sov_a3'] == 'CAN' and r.record['type'] == 'Major Highway' and r.record['scalerank'] <= 5)]
    rails = [r.shape for r in layer('cultural', 'railroads').iterShapeRecords() if near(r.shape) and r.record['scalerank'] <= 4]
    print(len(roads), 'highways', len(rails), 'railways', len(rivers), 'rivers')
    surface[draw(rails, 1) & (surface != TOWN)] = RAIL
    surface[river] = WATER
    surface[draw(roads, 1)] = ROAD
    surface[water] = WATER
    h = np.clip(np.round(height / STEP), 1, 200)
    h = ndimage.median_filter(h, 5)
    # Each lake is flat, one block below its shore.
    labels, n = ndimage.label(water)
    for i, box in enumerate(ndimage.find_objects(labels), 1):
        m = labels[box] == i
        if m.sum() < 40:
            continue
        # Joined lakes (Michigan-Huron, but also Superior at the Soo) step down along the chain.
        level = ndimage.minimum_filter(h[box], 5) if m.sum() > 9000 else np.full(m.shape, np.median(h[box][m]))
        h[box][m] = level[m] - 1
    great_lakes = {'Lake Superior': 183, 'Lake Michigan': 176, 'Lake Huron': 176, 'Lake Erie': 174, 'Lake Ontario': 74, 'Lake St. Clair': 175, 'Georgian Bay': 176}
    for rec in layer('physical', 'lakes').iterShapeRecords():
        if rec.record['name'] in great_lakes:
            h[draw([rec.shape])] = max(1, round(great_lakes[rec.record['name']] / STEP) - 1)
    h[river & ~water] = np.maximum(1, h[river & ~water] - 0)
    h = h.astype(np.uint8)

    cities = []
    for rec in layer('cultural', 'populated_places').iterRecords():
        x, y = grid(rec['LONGITUDE'], rec['LATITUDE'])
        if not (4 < x < W - 4 and 4 < y < D - 4) or rec['POP_MAX'] < 40000:
            continue
        inside = rec['ADM1NAME'] in STATES
        if inside or rec['POP_MAX'] > 400000:
            cities.append([rec['NAME'], round(float(x), 1), round(float(y), 1), int(rec['POP_MAX']), int(inside)])
    cities.sort(key=lambda c: -c[3])

    out = ROOT / 'src/maps/region'
    out.mkdir(parents=True, exist_ok=True)
    meta = dict(name='The Midwest', width=W, depth=D, cell=CELL, x0=X0, y0=Y0, step=STEP, projection=PROJ, states=[dict(name=s, at=centers[s], code=i + 1) for i, s in enumerate(STATES)], cities=cities,
                lakes=[dict(name=n, at=[round(float(v), 1) for v in grid(lon_, lat_)]) for n, lon_, lat_ in (('Lake Superior', -87.6, 47.75), ('Lake Michigan', -87.0, 43.6), ('Lake Huron', -82.4, 44.9), ('Lake Erie', -81.2, 42.2), ('Lake Ontario', -77.8, 43.65))],
                credits=['Region: Natural Earth', 'Land cover: USGS National Land Cover Database', 'Terrain tiles: Mapzen, USGS and others'])
    (out / 'index.js').write_text('// Made by tools/gis/build_region.py. Do not edit.\nexport const region = %s;\n' % json.dumps(meta, ensure_ascii=False, separators=(',', ':')))
    pack = lambda a: base64.b64encode(zlib.compress(a.astype(np.uint8).tobytes(), 9)).decode()
    delta = np.diff(h, axis=1, prepend=np.uint8(0)).astype(np.uint8)
    body = dict(height=pack(delta), surface=pack(surface), state=pack(state), lights=pack(np.round(lights * 7)))
    (out / 'data.js').write_text('// Made by tools/gis/build_region.py. Do not edit.\nexport const layers = %s;\n' % json.dumps(body, separators=(',\n', ':')))
    print({k: len(v) // 1024 for k, v in body.items()}, 'KB; heights', h.min(), h.max(), '; cities', len(cities))
    if args.preview:
        pal = np.array([[70, 120, 170], [70, 115, 70], [205, 185, 100], [165, 180, 110], [110, 150, 120], [170, 160, 150], [190, 90, 80], [60, 60, 65], [120, 90, 70]], float)
        im = pal[surface]
        gy, gx = np.gradient(h.astype(float))
        im *= np.clip(1 - gx * 0.1 - gy * 0.1, 0.6, 1.3)[..., None]
        im[~ours & (surface != WATER)] = im[~ours & (surface != WATER)] * 0.5 + 100
        edge = (state != np.roll(state, 1, 0)) | (state != np.roll(state, 1, 1))
        im[edge & (surface != WATER)] = 20
        im = Image.fromarray(np.clip(im, 0, 255).astype(np.uint8))
        dr = ImageDraw.Draw(im)
        for c in cities[:45]:
            dr.text((c[1], c[2]), c[0], fill='black')
        for s in meta['states'] + meta['lakes']:
            dr.text(s['at'], s['name'], fill='white')
        im.save(args.preview)


if __name__ == '__main__':
    main()
