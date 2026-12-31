# Credits and licences

| What | Where | Licence |
| --- | --- | --- |
| three.js r188 | `vendor/three.module.min.js` | MIT |
| Archivo typeface | `fonts/` | SIL Open Font License 1.1 (`fonts/OFL.txt`) |
| MakeHuman base mesh and morph targets | source of `assets/body.bin`, built by `tools/build_body.py` | CC0 1.0 (the data files; none of MakeHuman's program code is used) |
| Everything else in this folder | code, kits, crests, stadiums, faces, hair, sounds | made for this project |

`assets/body.bin`, `assets/body.json` and `assets/face.webp` are generated files. To rebuild them:

```
cd soccer/tools
python3 build_body.py <makehuman>/makehuman/data ../assets <path to the meshoptimizer npm package> 1
python3 build_face.py ../assets
```

Player faces are original, stylised approximations made from morph weights. None of them is a scan or a licensed likeness.
