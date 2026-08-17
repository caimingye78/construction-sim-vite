import * as THREE from 'three';
import { KIND_COLOR, type ComponentKind } from './types';

/** 组件材质缓存 */
const matCache = new Map<ComponentKind, THREE.MeshStandardMaterial>();

export function componentMaterial(kind: ComponentKind): THREE.MeshStandardMaterial {
  let m = matCache.get(kind);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: KIND_COLOR[kind],
      roughness: 0.55,
      metalness: 0.35,
    });
    matCache.set(kind, m);
  }
  return m;
}

/** 生成组件网格（含边缘线框，便于看清结构） */
export function makeComponentMesh(
  kind: ComponentKind,
  size: [number, number, number],
): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const mesh = new THREE.Mesh(geo, componentMaterial(kind));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  g.add(mesh);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 }),
  );
  g.add(edges);
  return g;
}

/** 料场/地面的简单纹理地面 */
export function makeGround(size: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(size, size);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x232b38,
    roughness: 0.95,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

/** 料场网格线（标注取料区域） */
export function makeYardMarker(size: number): THREE.Group {
  const g = new THREE.Group();
  const line = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.PlaneGeometry(size, size)),
    new THREE.LineBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.55 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.y = 0.02;
  g.add(line);
  return g;
}
