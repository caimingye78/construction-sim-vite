import * as THREE from 'three';

/* ============================================================
 * 塔吊（Tower Crane）：塔身 + 可回转起重臂 + 配重臂 + 可滑动吊钩
 * 塔基位于 (0, 0, 12)，臂长 22，覆盖半径 22 的整个工地。
 * 吊钩动画：pickup(取料) → lift(升) → swing(回转+平移) → lower(降) → drop(释放)
 * ============================================================ */
export class Crane {
  group = new THREE.Group();
  hook = new THREE.Group();
  private boom: THREE.Group;
  private towerTopY = 28;
  private armMin = 3;
  private armMax = 21;
  private slewSpeed = 0.9; // rad/s

  constructor() {
    const legMat = new THREE.MeshStandardMaterial({ color: 0xd8a13a, metalness: 0.6, roughness: 0.4 });
    const legGeo = new THREE.BoxGeometry(0.28, 28, 0.28);
    for (const [lx, lz] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]] as const) {
      const leg = new THREE.Mesh(legGeo, legMat);
      leg.position.set(lx, 14, lz);
      leg.castShadow = true;
      this.group.add(leg);
    }
    // 塔顶回转平台
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.5, 1.6),
      new THREE.MeshStandardMaterial({ color: 0xc98f2d, metalness: 0.6, roughness: 0.45 }),
    );
    top.position.y = 28.2;
    this.group.add(top);

    // 起重臂（默认指向 +Z，可回转）
    this.boom = new THREE.Group();
    const boomMat = new THREE.MeshStandardMaterial({ color: 0xe0a93f, metalness: 0.5, roughness: 0.5 });
    const boomBeam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 22), boomMat);
    boomBeam.position.set(0, 29.4, 8);
    this.boom.add(boomBeam);
    const boomTop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 22), boomMat);
    boomTop.position.set(0, 29.7, 8);
    this.boom.add(boomTop);
    // 臂端拉索
    const cable = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 29.2, 0),
        new THREE.Vector3(0, 29.5, 19),
      ]),
      new THREE.LineBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.5 }),
    );
    this.boom.add(cable);
    // 配重臂（-Z）
    const cw = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 4.5), boomMat);
    cw.position.set(0, 29.4, -4.5);
    this.boom.add(cw);

    // 初始朝向：指向建筑（-Z 方向 → slew = π）
    this.boom.rotation.y = Math.PI;
    this.group.add(this.boom);
    this.group.position.set(0, 0, 12);

    // 吊钩小车 + 吊钩（沿臂 +Z 方向滑动）
    this.hook.position.set(0, 29, 8);
    const trolley = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.35, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xffc24d, metalness: 0.55, roughness: 0.4 }),
    );
    this.hook.add(trolley);
    const cablePoints = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -3.5, 0)];
    const hookLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(cablePoints),
      new THREE.LineBasicMaterial({ color: 0xbbbbbb }),
    );
    this.hook.add(hookLine);
    const hookMesh = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.07, 8, 16, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.8, roughness: 0.3 }),
    );
    hookMesh.rotation.z = Math.PI;
    hookMesh.position.y = -3.5;
    this.hook.add(hookMesh);

    this.boom.add(this.hook);
  }

  get hookWorldPos(): THREE.Vector3 {
    const v = new THREE.Vector3();
    this.hook.getWorldPosition(v);
    return v;
  }

  /** 吊钩在臂上的 offset（沿臂方向） */
  get hookOffset(): number {
    return this.hook.position.z;
  }

  /** 是否正在移动 */
  isMoving(): boolean {
    return !this.isAtTarget();
  }

  private lastTarget: THREE.Vector3 = new THREE.Vector3();
  private arrived = true;

  /** 平滑移动吊钩到世界坐标目标（回转 + 小车滑动 + 升降） */
  moveTo(worldTarget: THREE.Vector3, speed = 3.4, dt = 1 / 60): boolean {
    this.lastTarget.copy(worldTarget);
    this.arrived = false;

    const tower = this.group.position; // (0, 0, 12)
    const dx = worldTarget.x - tower.x;
    const dz = worldTarget.z - tower.z;
    const dist = Math.hypot(dx, dz);
    const desiredOffset = THREE.MathUtils.clamp(dist, this.armMin, this.armMax);
    const desiredSlew = Math.atan2(dx, dz);

    // 回转（slew）平滑转向
    const dAng = Math.atan2(
      Math.sin(desiredSlew - this.boom.rotation.y),
      Math.cos(desiredSlew - this.boom.rotation.y),
    );
    const angStep = Math.min(Math.abs(dAng), this.slewSpeed * dt) * Math.sign(dAng);
    this.boom.rotation.y += angStep;
    const reachedAngle = Math.abs(dAng) < 0.04;

    // 小车沿臂滑动
    const curOff = this.hook.position.z;
    const offStep =
      Math.min(Math.abs(desiredOffset - curOff), speed * dt) * Math.sign(desiredOffset - curOff);
    this.hook.position.z = curOff + offStep;
    const reachedOffset = Math.abs(desiredOffset - curOff) < 0.04;

    // 升降
    const desiredY = Math.min(worldTarget.y, this.towerTopY);
    const yStep =
      Math.min(Math.abs(desiredY - this.hook.position.y), speed * 0.85 * dt) *
      Math.sign(desiredY - this.hook.position.y);
    this.hook.position.y += yStep;
    const reachedY = Math.abs(desiredY - this.hook.position.y) < 0.04;

    const done = reachedAngle && reachedOffset && reachedY;
    if (done) this.arrived = true;
    return done;
  }

  /** 是否已到达最近一次目标 */
  isAtTarget(): boolean {
    return this.arrived;
  }

  /** 吊钩瞬移（重置用）：worldTarget 相对塔心换算为回转+offset */
  snapTo(worldTarget: THREE.Vector3): void {
    const tower = this.group.position;
    const dx = worldTarget.x - tower.x;
    const dz = worldTarget.z - tower.z;
    const dist = Math.hypot(dx, dz);
    this.boom.rotation.y = Math.atan2(dx, dz);
    this.hook.position.z = THREE.MathUtils.clamp(dist, this.armMin, this.armMax);
    this.hook.position.y = Math.min(worldTarget.y, this.towerTopY);
    this.arrived = true;
  }
}

/* ============================================================
 * 供料卡车（Truck）：周期运输，开到料场卸料
 * ============================================================ */
export class Truck {
  group = new THREE.Group();
  private parked = new THREE.Vector3(-26, 0, -12);
  private unloadPos = new THREE.Vector3(-10.5, 0, -8.5);
  private state: 'parked' | 'in' | 'unloading' | 'out' = 'parked';
  private t = 0;

  constructor() {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xcf5f3a, metalness: 0.35, roughness: 0.6 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2f36, roughness: 0.7 });

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 1.7), bodyMat);
    cabin.position.set(0.9, 1.15, 0);
    cabin.castShadow = true;
    this.group.add(cabin);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 1.3), dark);
    windshield.position.set(1.75, 1.2, 0);
    this.group.add(windshield);

    const bed = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.8, 1.9), dark);
    bed.position.set(-1.6, 1.1, 0);
    bed.castShadow = true;
    this.group.add(bed);

    // 车轮
    const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: 0.9 });
    for (const [wx, wz] of [[1.4, 1], [1.4, -1], [-2.4, 1], [-2.4, -1]] as const) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(wx, 0.42, wz);
      this.group.add(w);
    }
    this.group.position.copy(this.parked);
    this.group.rotation.y = Math.PI / 2.4;
  }

  get parkedPos(): THREE.Vector3 {
    return this.parked;
  }

  get unloadingPos(): THREE.Vector3 {
    return this.unloadPos;
  }

  get isBusy(): boolean {
    return this.state !== 'parked';
  }

  /** 开进来卸货 */
  startUnload(): void {
    if (this.state !== 'parked') return;
    this.state = 'in';
    this.t = 0;
  }

  /** 卸货完成后开走 */
  leave(): void {
    if (this.state === 'unloading') this.state = 'out';
  }

  /** 返回 true 表示本轮完成 */
  update(dt: number): boolean {
    this.t += dt;
    const speed = 7.0;
    switch (this.state) {
      case 'in': {
        const p = this.group.position;
        p.x += (this.unloadPos.x - p.x) * Math.min(1, speed * dt * 1.6);
        p.z += (this.unloadPos.z - p.z) * Math.min(1, speed * dt * 1.6);
        this.group.rotation.y = Math.PI / 2.4;
        if (p.distanceTo(this.unloadPos) < 0.2) {
          this.state = 'unloading';
          this.t = 0;
        }
        return false;
      }
      case 'unloading': {
        if (this.t > 0.5) {
          this.state = 'out';
          this.t = 0;
        }
        return false;
      }
      case 'out': {
        const p = this.group.position;
        p.x += (this.parked.x - p.x) * Math.min(1, speed * dt * 1.4);
        p.z += (this.parked.z - p.z) * Math.min(1, speed * dt * 1.4);
        if (p.distanceTo(this.parked) < 0.3) {
          this.state = 'parked';
          return true;
        }
        return false;
      }
      default:
        return false;
    }
  }
}

/* ============================================================
 * 紧固机器人（Fastening Robot）：移动到连接点做紧固动画
 * ============================================================ */
export class Robot {
  group = new THREE.Group();
  private basePos = new THREE.Vector3(6.5, 0, 3.5);
  private target: THREE.Vector3 = new THREE.Vector3();
  private state: 'idle' | 'move' | 'fasten' | 'return' = 'idle';
  private t = 0;
  private arm: THREE.Mesh;

  constructor() {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.9, 0.6),
      new THREE.MeshStandardMaterial({ color: 0x4dc3ff, metalness: 0.4, roughness: 0.5 }),
    );
    body.position.y = 0.55;
    body.castShadow = true;
    this.group.add(body);

    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.3, 0.3),
      new THREE.MeshStandardMaterial({ color: 0x2b3748, metalness: 0.5, roughness: 0.4 }),
    );
    head.position.y = 1.22;
    head.castShadow = true;
    this.group.add(head);

    // 机械臂（紧固工具）
    this.arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.5, 0.12),
      new THREE.MeshStandardMaterial({ color: 0xffb84d, metalness: 0.7, roughness: 0.35 }),
    );
    this.arm.position.set(0.25, 1.15, 0);
    this.arm.castShadow = true;
    this.group.add(this.arm);

    // 底座轮子
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0x14161a });
    for (const [wx, wz] of [[-0.35, 0.32], [-0.35, -0.32], [0.35, 0.32], [0.35, -0.32]] as const) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), wheelMat);
      w.position.set(wx, 0.13, wz);
      this.group.add(w);
    }
    this.group.position.copy(this.basePos);
  }

  get isBusy(): boolean {
    return this.state !== 'idle';
  }

  /** 派去紧固某连接点 */
  dispatch(pos: THREE.Vector3): void {
    if (this.state !== 'idle') return;
    this.target.copy(pos);
    this.state = 'move';
    this.t = 0;
  }

  /** 返回 true 表示完成一轮并回到原位 */
  update(dt: number): boolean {
    this.t += dt;
    const speed = 6.0;
    switch (this.state) {
      case 'move': {
        const p = this.group.position;
        const desired = new THREE.Vector3(this.target.x, 0, this.target.z);
        const diff = desired.clone().sub(p);
        const dist = diff.length();
        if (dist < 0.12) {
          this.state = 'fasten';
          this.t = 0;
        } else {
          p.add(diff.normalize().multiplyScalar(Math.min(dist, speed * dt)));
          this.group.rotation.y = Math.atan2(diff.x, diff.z);
        }
        return false;
      }
      case 'fasten': {
        // 机械臂往复运动模拟紧固
        this.arm.rotation.x = Math.sin(this.t * 14) * 0.7;
        this.arm.position.y = 1.15 + Math.abs(Math.sin(this.t * 14)) * 0.25;
        if (this.t > 0.6) {
          this.state = 'return';
          this.t = 0;
        }
        return false;
      }
      case 'return': {
        const p = this.group.position;
        const diff = this.basePos.clone().sub(p);
        const dist = diff.length();
        if (dist < 0.2) {
          p.copy(this.basePos);
          this.arm.rotation.x = 0;
          this.arm.position.y = 1.15;
          this.state = 'idle';
          return true;
        }
        p.add(diff.normalize().multiplyScalar(Math.min(dist, speed * dt)));
        this.group.rotation.y = Math.atan2(diff.x, diff.z);
        return false;
      }
      default:
        return false;
    }
  }
}
