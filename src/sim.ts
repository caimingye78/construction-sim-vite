import * as THREE from 'three';
import { buildPlan, BLD } from './building';
import { makeComponentMesh } from './geometry';
import { PhysicsWorld } from './physics';
import { Crane, Truck, Robot } from './entities';
import type { ComponentSpec, Phase, SimCallbacks } from './types';

/** 料场位置（塔吊覆盖半径内） */
const YARD = { x: -8, z: -4 };

/** 挂钩线缆长度（吊钩到钩子） */
const CABLE = 3.5;

/** 吊装安全高度（高于建筑最终顶 18.7 + 组件吊挂余量） */
const SAFE_Y = 24;

interface Installed {
  spec: ComponentSpec;
  mesh: THREE.Group;
  time: number;
}

export class Simulation {
  private scene: THREE.Scene;
  private physics: PhysicsWorld;
  private crane: Crane;
  private truck: Truck;
  private robot: Robot;
  private cb: SimCallbacks;

  plan: ComponentSpec[] = [];
  private installed = new Map<string, Installed>();
  private idx = 0;

  phase: Phase = 'idle';
  private phaseT = 0;
  private hangId: string | null = null;
  private hangMesh: THREE.Group | null = null;
  private hangSpec: ComponentSpec | null = null;
  private placeT = 0;
  private placed = false;
  private truckPending = false;
  private yardCount = 0;
  private fastenSent = false;
  private startTime = 0;
  private paused = false;
  private speed = 1;
  private focusTarget: THREE.Vector3 | null = null;

  constructor(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    crane: Crane,
    truck: Truck,
    robot: Robot,
    cb: SimCallbacks,
  ) {
    this.scene = scene;
    this.physics = physics;
    this.crane = crane;
    this.truck = truck;
    this.robot = robot;
    this.cb = cb;
    this.plan = buildPlan();
  }

  get totalCount(): number {
    return this.plan.length;
  }

  get installedCount(): number {
    return this.installed.size;
  }

  get isPaused(): boolean {
    return this.paused;
  }

  setPaused(v: boolean): void {
    this.paused = v;
    if (!v && this.phase === 'idle') this.begin();
  }

  setSpeed(s: number): void {
    this.speed = s;
  }

  get simTime(): number {
    return this.startTime > 0 ? performance.now() - this.startTime : 0;
  }

  begin(): void {
    if (this.phase !== 'idle') return;
    this.startTime = performance.now();
    this.log('🚧 自主施工开始：5 层建筑，共 ' + this.totalCount + ' 个组件', 'sys');
    this.enter('truck-in');
  }

  /** 相机追踪目标（供 OrbitControls 平滑跟随） */
  get focusPoint(): THREE.Vector3 | null {
    return this.focusTarget;
  }

  private enter(p: Phase): void {
    this.phase = p;
    this.phaseT = 0;
    this.cb.onPhase(p);
    switch (p) {
      case 'truck-in':
        this.truckPending = true;
        this.truck.startUnload();
        this.cb.onTask('🚚 材料运输：卡车进场');
        break;
      case 'pickup':
        this.cb.onTask('🏗️ 吊装：' + this.currentLabel());
        break;
      case 'lift-up':
        this.cb.onTask('⬆️ 吊装：提升 ' + this.currentLabel());
        break;
      case 'swing':
        this.cb.onTask('🔄 吊装：回转就位 ' + this.currentLabel());
        break;
      case 'lower':
        this.cb.onTask('⬇️ 吊装：下落就位 ' + this.currentLabel());
        break;
      case 'place':
        this.cb.onTask('🔩 落位 + 结构稳定检测 ' + this.currentLabel());
        break;
      case 'fasten':
        this.cb.onTask('🤖 紧固机器人：锁定 ' + this.currentLabel());
        break;
      case 'validate':
        this.cb.onTask('✅ 结构验证：第 ' + this.currentFloor() + ' 层');
        break;
      case 'next-floor':
        this.cb.onTask('📐 开始第 ' + this.currentFloor() + ' 层');
        break;
      case 'done':
        this.cb.onTask('🎉 建筑完成！');
        break;
    }
  }

  private currentSpec(): ComponentSpec {
    return this.plan[this.idx];
  }

  private currentLabel(): string {
    return this.currentSpec().label;
  }

  private currentFloor(): number {
    return this.currentSpec().floor;
  }

  /** 料场槽位（网格排布，避免组件重叠） */
  private yardSlot(i: number): { x: number; z: number; y: number } {
    const col = i % 3;
    const row = Math.floor(i / 3) % 2;
    const tier = Math.floor(i / 6);
    return {
      x: YARD.x + (col - 1) * 1.3,
      z: YARD.z + row * 1.6,
      y: 0.5 + tier * 1.1,
    };
  }

  /** 当前组件生成到料场（视觉堆料） */
  private spawnAtYard(spec: ComponentSpec): THREE.Group {
    const mesh = makeComponentMesh(spec.kind, spec.size);
    const slot = this.yardSlot(this.idx);
    const halfH = spec.size[1] / 2;
    mesh.position.set(slot.x, slot.y + halfH, slot.z);
    mesh.rotation.y = spec.rotationY;
    this.scene.add(mesh);
    return mesh;
  }

  private log(text: string, cls?: 'ok' | 'warn' | 'danger' | 'sys'): void {
    this.cb.onLog(text, cls);
  }

  /** 更新循环（由 main 每帧调用） */
  update(rawDt: number): void {
    if (this.paused) return;
    const dt = Math.min(rawDt, 0.05) * this.speed;

    // 塔吊/卡车/机器人 常驻动画更新
    this.truck.update(dt);
    this.robot.update(dt);

    // 吊装中的组件跟随吊钩
    if (this.hangId && this.hangMesh && this.hangSpec) {
      const hookPos = this.crane.hookWorldPos;
      const halfH = this.hangSpec.size[1] / 2;
      this.hangMesh.position.set(
        hookPos.x,
        hookPos.y - CABLE - halfH,
        hookPos.z,
      );
      this.hangMesh.rotation.y = this.hangSpec.rotationY;
      this.focusTarget = this.hangMesh.position.clone();
    } else if (this.robot.isBusy) {
      this.focusTarget = this.robot.group.position.clone();
    }

    this.phaseT += dt;

    switch (this.phase) {
      case 'truck-in': {
        // 料场有存货 → 直接取料（卡车每 3 个组件补一趟）
        if (this.yardCount > 0) {
          this.yardCount--;
          const spec = this.currentSpec();
          this.hangMesh = this.spawnAtYard(spec);
          this.hangSpec = spec;
          this.hangId = spec.id;
          this.enter('pickup');
          break;
        }
        // 叫卡车补料
        if (!this.truckPending) {
          this.truckPending = true;
          this.truck.startUnload();
        }
        const p = this.truck.group.position;
        if (p.distanceTo(this.truck.unloadingPos) < 0.5) {
          this.truckPending = false;
          this.yardCount = 2; // 本次消耗 1 个，余 2 个存货
          const spec = this.currentSpec();
          this.hangMesh = this.spawnAtYard(spec);
          this.hangSpec = spec;
          this.hangId = spec.id;
          this.enter('pickup');
        }
        break;
      }

      case 'pickup': {
        // 吊钩移到料场组件上方
        const spec = this.hangSpec!;
        const target = new THREE.Vector3(
          this.hangMesh!.position.x,
          this.hangMesh!.position.y + spec.size[1] / 2 + CABLE + 0.2,
          this.hangMesh!.position.z,
        );
        if (this.crane.moveTo(target, 7.0, dt)) {
          this.enter('lift-up');
        }
        break;
      }

      case 'lift-up': {
        // 垂直提升到安全高度
        const hp = this.crane.hookWorldPos;
        const target = new THREE.Vector3(hp.x, SAFE_Y, hp.z);
        if (this.crane.moveTo(target, 6.5, dt)) {
          this.enter('swing');
        }
        break;
      }

      case 'swing': {
        // 回转 + 平移到位（目标正上方）
        const spec = this.hangSpec!;
        const target = new THREE.Vector3(spec.target[0], SAFE_Y, spec.target[2]);
        if (this.crane.moveTo(target, 7.0, dt)) {
          this.enter('lower');
        }
        break;
      }

      case 'lower': {
        // 下降到目标位置（组件底贴着支撑面）
        const spec = this.hangSpec!;
        const target = new THREE.Vector3(
          spec.target[0],
          spec.target[1] + spec.size[1] / 2 + CABLE + 0.05,
          spec.target[2],
        );
        if (this.crane.moveTo(target, 5.5, dt)) {
          this.enter('place');
        }
        break;
      }

      case 'place': {
        const spec = this.hangSpec!;
        if (!this.placed) {
          // 释放组件：加入物理世界（动态），落位稳定后固定
          const mesh = this.hangMesh!;
          this.physics.addComponent(
            spec.id,
            [spec.target[0], spec.target[1] + 0.12, spec.target[2]],
            [spec.size[0] / 2, spec.size[1] / 2, spec.size[2] / 2],
            mesh,
          );
          this.placed = true;
          this.placeT = 0;
          this.log('🔧 ' + spec.label + ' 就位，稳定检测中…');
        }
        this.placeT += dt;
        // 等待稳定（静止或 1.2s 超时）
        const sleeping = this.physics.isSleeping(spec.id);
        if (sleeping || this.placeT > 0.7) {
          // 检查位置偏差：落位后是否仍在公差内（结构验证第一关）
          const pos = this.physics.positionOf(spec.id)!;
          const drift = new THREE.Vector3(
            pos.x - spec.target[0],
            pos.y - spec.target[1],
            pos.z - spec.target[2],
          ).length();
          if (drift > 0.6) {
            this.log('⚠️ ' + spec.label + ' 落位偏差过大（' + drift.toFixed(2) + 'm），重新吊装', 'warn');
            // 重新吊装：移除物理，回到 pickup
            this.physics.removeBody(spec.id);
            this.scene.remove(this.hangMesh!);
            this.hangMesh = this.spawnAtYard(spec);
            this.placed = false;
            this.enter('pickup');
            break;
          }
          // 固定为结构一部分
          this.physics.fixBody(spec.id);
          this.installed.set(spec.id, {
            spec,
            mesh: this.hangMesh!,
            time: this.phaseT,
          });
          this.hangId = null;
          this.hangMesh = null;
          this.hangSpec = null;
          this.placed = false;
          this.log('✔️ ' + spec.label + ' 落位稳定', 'ok');
          this.enter('fasten');
        }
        break;
      }

      case 'fasten': {
        // 派发一次：机器人去连接点紧固
        if (!this.fastenSent) {
          this.fastenSent = true;
          const spec = this.currentSpec();
          const connect = new THREE.Vector3(
            spec.target[0] * 0.7 + 0.6,
            0,
            spec.target[2] * 0.7 + 0.6,
          );
          this.robot.dispatch(connect);
          break;
        }
        // 机器人完成一轮并回到原位 → 紧固完成，推进
        if (this.phaseT > 1.6 && !this.robot.isBusy) {
          this.fastenSent = false;
          const spec = this.currentSpec();
          this.log('🤖 紧固完成：' + spec.label, 'ok');
          this.advanceAfterInstall();
        }
        break;
      }

      case 'validate': {
        if (this.phaseT > 1.0) {
          this.runValidation();
        }
        break;
      }

      case 'next-floor': {
        if (this.phaseT > 0.8) {
          this.enter('truck-in');
        }
        break;
      }

      case 'done':
        break;

      default:
        break;
    }
  }

  /** 安装完一个组件后的推进逻辑 */
  private advanceAfterInstall(): void {
    this.cb.onProgress(this.installed.size, this.totalCount);
    this.idx++;
    if (this.idx >= this.plan.length) {
      this.enter('validate');
      return;
    }
    // 判断是否进入新楼层（或地基后第一层）
    const prevFloor = this.plan[this.idx - 1].floor;
    const nextFloor = this.plan[this.idx].floor;
    if (nextFloor !== prevFloor) {
      this.enter('validate');
    } else {
      this.enter('truck-in');
    }
  }

  /** 结构验证：检查刚完成楼层所有组件位置公差 + 物理静止 */
  private runValidation(): void {
    const lastSpec = this.plan[this.idx - 1];
    const floor = lastSpec.floor;
    const floorName = floor === 0 ? '地基' : '第 ' + floor + ' 层';
    const floorSpecs = this.plan.filter((s) => s.floor === floor);
    let ok = 0;
    let checked = 0;
    for (const s of floorSpecs) {
      const inst = this.installed.get(s.id);
      if (!inst) continue;
      checked++;
      const pos = this.physics.positionOf(s.id);
      if (!pos) continue;
      const drift = new THREE.Vector3(
        pos.x - s.target[0],
        pos.y - s.target[1],
        pos.z - s.target[2],
      ).length();
      if (drift < 0.25) ok++;
      else this.log('⚠️ ' + s.label + ' 偏差 ' + drift.toFixed(2) + 'm', 'warn');
    }
    const pass = checked === floorSpecs.length && ok === floorSpecs.length;
    if (pass) {
      this.log('✅ ' + floorName + '结构验证通过（' + checked + '/' + checked + ' 组件公差内）', 'ok');
    } else {
      this.log('⚠️ ' + floorName + '验证未通过：' + ok + '/' + checked, 'danger');
    }

    if (this.installed.size >= this.totalCount && pass) {
      this.finish();
      return;
    }
    this.enter('next-floor');
  }

  private finish(): void {
    this.enter('done');
    const timeSec = (performance.now() - this.startTime) / 1000;
    this.log('🎉 五层楼施工完成！总耗时 ' + timeSec.toFixed(1) + 's', 'sys');
    this.cb.onDone({
      total: this.totalCount,
      floors: BLD.floors,
      timeSec,
    });
  }
}
