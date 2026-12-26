# 3D Model Sources & Licenses

- `racing-driver.glb` and `racing-glove.glb` are original models made for this project. The seated driver uses the car's +Z forward axis. The left glove and forearm use wheel-local coordinates and a five-joint skin, mirrored for the right hand. The renderer applies crew colours and driver numbers at runtime. Both assets use Meshopt compression.

- `f226.glb` — **Formula F226** by [CarlosCG31](https://sketchfab.com/3d-models/formula-f226-a4dd03155ab64a6a9b7c677af189c1a1), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  - Packaged web asset (meshopt-compressed, grouped by named F1 components) sourced from [BadCodesGG/interactive-f1](https://github.com/BadCodesGG/interactive-f1) (MIT repository; 3D model remains under CC BY 4.0).
  - Dynamically recolored at runtime via Three.js `InstancedMesh` materials for the 2026 F1 grid.
