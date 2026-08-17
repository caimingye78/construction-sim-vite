/** 共享类型定义 */

export type ComponentKind = 'foundation' | 'column' | 'beam' | 'slab' | 'wall';

export interface ComponentSpec {
  /** 唯一 id，如 L2-C1 */
  id: string;
  kind: ComponentKind;
  /** 0 = 地基, 1..5 = 楼层 */
  floor: number;
  /** 显示名，如 "第2层 · 柱 C1" */
  label: string;
  /** 尺寸 [w, h, d]（米） */
  size: [number, number, number];
  /** 目标中心位置 [x, y, z] */
  target: [number, number, number];
  /** 绕 Y 轴旋转（弧度） */
  rotationY: number;
  /** 全局安装顺序 */
  order: number;
}

export type Phase =
  | 'idle'
  | 'truck-in'
  | 'pickup'
  | 'lift-up'
  | 'swing'
  | 'lower'
  | 'place'
  | 'fasten'
  | 'validate'
  | 'next-floor'
  | 'done';

export interface SimCallbacks {
  onLog: (text: string, cls?: 'ok' | 'warn' | 'danger' | 'sys') => void;
  onProgress: (done: number, total: number) => void;
  onTask: (text: string) => void;
  onPhase: (phase: Phase) => void;
  onDone: (stats: { total: number; floors: number; timeSec: number }) => void;
  onCamFocus: (pos: [number, number, number]) => void;
}

export const KIND_LABEL: Record<ComponentKind, string> = {
  foundation: '地基',
  column: '柱',
  beam: '梁',
  slab: '楼板',
  wall: '墙',
};

export const KIND_COLOR: Record<ComponentKind, number> = {
  foundation: 0x5a6b7d,
  column: 0x8aa7c4,
  beam: 0x6f9bd8,
  slab: 0x9fb4c8,
  wall: 0x7d93a8,
};
