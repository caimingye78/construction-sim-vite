import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';

export interface PhysBody {
  body: RAPIER.RigidBody;
  /** 网格对象（用于同步位置） */
  mesh: THREE.Object3D;
  halfExtents: [number, number, number];
  active: boolean;
}

/** Rapier 物理世界封装（结构验证 + 吊装落位模拟） */
export class PhysicsWorld {
  world!: RAPIER.World;
  bodies = new Map<string, PhysBody>();
  private ready = false;

  async init(): Promise<void> {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.ready = true;
  }

  get isReady(): boolean {
    return this.ready;
  }

  /** 地面（静态大板） */
  addGround(halfW: number): void {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(0, -1, 0),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfW, 1, halfW),
      body,
    );
  }

  /** 料场地面（供组件堆叠） */
  addYardGround(halfW: number, x: number, z: number): void {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, -0.5, z),
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(halfW, 0.5, halfW), body);
  }

  /** 添加一个动态组件（吊装/堆叠时受重力） */
  addComponent(
    id: string,
    pos: [number, number, number],
    halfExtents: [number, number, number],
    mesh: THREE.Object3D,
  ): void {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(pos[0], pos[1], pos[2])
        .setLinearDamping(0.6)
        .setAngularDamping(1.2)
        .setCcdEnabled(true),
    );
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfExtents[0], halfExtents[1], halfExtents[2])
        .setFriction(0.8)
        .setRestitution(0.02),
      body,
    );
    this.bodies.set(id, {
      body,
      mesh,
      halfExtents,
      active: true,
    });
  }

  /** 组件就位后固定为静态（成为结构一部分） */
  fixBody(id: string): void {
    const b = this.bodies.get(id);
    if (!b) return;
    b.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
  }

  /** 移除组件（卸载用） */
  removeBody(id: string): void {
    const b = this.bodies.get(id);
    if (!b) return;
    this.world.removeRigidBody(b.body);
    this.bodies.delete(id);
  }

  /** 获取组件当前位置（物理模拟中的实际位置） */
  positionOf(id: string): THREE.Vector3 | null {
    const b = this.bodies.get(id);
    if (!b) return null;
    const t = b.body.translation();
    return new THREE.Vector3(t.x, t.y, t.z);
  }

  /** 组件是否已经静止（速度低于阈值） */
  isSleeping(id: string): boolean {
    const b = this.bodies.get(id);
    if (!b) return true;
    const lv = b.body.linvel();
    const av = b.body.angvel();
    const speed = Math.hypot(lv.x, lv.y, lv.z) + Math.hypot(av.x, av.y, av.z);
    return speed < 0.05;
  }

  /** 步进物理 + 同步网格 */
  step(dt: number): void {
    if (!this.ready) return;
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();

    for (const b of this.bodies.values()) {
      if (!b.active) continue;
      const t = b.body.translation();
      const r = b.body.rotation();
      b.mesh.position.set(t.x, t.y, t.z);
      b.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}
