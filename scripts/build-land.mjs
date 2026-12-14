// Land polygons for the engraved globe, from Natural Earth via world-atlas (public domain).
// Output: public/land.json = [[ring, ring…], …] of [lon, lat]; filled into a mask canvas at runtime.
import { readFileSync, writeFileSync } from "node:fs";
import { feature } from "topojson-client";

const topo = JSON.parse(readFileSync(new URL("../node_modules/world-atlas/land-50m.json", import.meta.url)));
const land = feature(topo, topo.objects.land);
const polys = [];
for (const f of land.features ?? [land]) {
  const g = f.geometry;
  const list = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const p of list) polys.push(p.map((ring) => ring.map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)])));
}
writeFileSync(new URL("../public/land.json", import.meta.url), JSON.stringify(polys));
console.log(`${polys.length} polygons, ${polys.flat(2).length} points`);
