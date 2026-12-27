/**
 * Finding the way along real streets: shortest path over the street graph a
 * map comes with. No Three.js here, so it can be tested on its own.
 *
 * streets = { nodes: [x, y, x, y...], edges: [[a, b, [x, y...bends]]...] }
 */
export class StreetNetwork {
  constructor({ nodes, edges }) {
    this.count = nodes.length / 2;
    this.nodes = nodes;
    this.links = Array.from({ length: this.count }, () => []);
    for (const [a, b, bends] of edges) {
      const points = [];
      for (let i = 0; i < bends.length; i += 2) points.push([bends[i], bends[i + 1]]);
      const line = [this.at(a), ...points, this.at(b)];
      const length = line.slice(1).reduce((n, p, i) => n + Math.hypot(p[0] - line[i][0], p[1] - line[i][1]), 0);
      this.links[a].push({ to: b, length, points });
      this.links[b].push({ to: a, length, points: [...points].reverse() });
    }
    this.cache = new Map();
  }

  at(i) {
    return [this.nodes[i * 2], this.nodes[i * 2 + 1]];
  }

  nearest(x, y) {
    let best = 0;
    let d = Infinity;
    for (let i = 0; i < this.count; i++) {
      const n = Math.hypot(this.nodes[i * 2] - x, this.nodes[i * 2 + 1] - y);
      if (n < d) [best, d] = [i, n];
    }
    return best;
  }

  /** Points from (ax, ay) to (bx, by): straight there if close, else by street. */
  route(ax, ay, bx, by) {
    const key = [ax, ay, bx, by].map(Math.round).join();
    const known = this.cache.get(key);
    if (known) return known;
    const a = this.nearest(ax, ay);
    const b = this.nearest(bx, by);
    const middle = a === b || Math.hypot(ax - bx, ay - by) < 12 ? [] : this.path(a, b);
    const route = [[ax, ay], ...middle, [bx, by]];
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(key, route);
    return route;
  }

  /** A* from node a to node b. */
  path(a, b) {
    const [gx, gy] = this.at(b);
    const guess = (i) => Math.hypot(this.nodes[i * 2] - gx, this.nodes[i * 2 + 1] - gy);
    const cost = new Map([[a, 0]]);
    const from = new Map();
    const open = new Map([[a, guess(a)]]);
    while (open.size) {
      let here = null;
      let low = Infinity;
      for (const [i, f] of open) if (f < low) [here, low] = [i, f];
      open.delete(here);
      if (here === b) break;
      for (const link of this.links[here]) {
        const next = cost.get(here) + link.length;
        if (next >= (cost.get(link.to) ?? Infinity)) continue;
        cost.set(link.to, next);
        from.set(link.to, { node: here, points: link.points });
        open.set(link.to, next + guess(link.to));
      }
    }
    const out = [this.at(b)];
    for (let i = b; from.has(i); i = from.get(i).node) out.unshift(this.at(from.get(i).node), ...from.get(i).points);
    return out;
  }
}
