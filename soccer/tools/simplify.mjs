// simplify.mjs - called by build_body.py: reduces triangle lists with meshoptimizer (MIT, npm i meshoptimizer).
// node simplify.mjs <meshoptimizer dir> <job.json> : every job { pos, attr, na, weights, tri, targets: [n, ...], error } → { tris: [[...], ...] }
import { readFileSync, writeFileSync } from 'node:fs';
const { MeshoptSimplifier: S } = await import(process.argv[2] + '/index.js'); await S.ready; S.useExperimentalFeatures = true;
const jobs = JSON.parse(readFileSync(process.argv[3])), out = [];
for (const j of jobs) {
  const pos = new Float32Array(j.pos), idx = new Uint32Array(j.tri), at = new Float32Array(j.attr); const r = [];
  j.targets.forEach((n, k) => { const [q] = S.simplifyWithAttributes(idx, pos, 3, at, j.na, j.weights, null, n * 3, j.error ?? 1, j.flags?.[k] ?? []); r.push(Array.from(q)); });
  out.push(r);
}
writeFileSync(process.argv[3] + '.out', JSON.stringify(out));
