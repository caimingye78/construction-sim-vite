import type { ComponentSpec } from './types';

/** 建筑尺寸参数（米） */
export const BLD = {
  /** 建筑基底 X 半跨 */
  halfX: 3,
  /** 建筑基底 Z 半跨 */
  halfZ: 2,
  /** 层高 */
  floorH: 3,
  /** 柱截面 */
  col: 0.4,
  /** 梁截面 */
  beam: 0.32,
  /** 楼板厚度 */
  slabT: 0.24,
  /** 墙厚 */
  wallT: 0.2,
  /** 墙高 */
  wallH: 2.55,
  floors: 5,
};

/** 地基中心高度（底贴地面：底 = 0，顶 = 0.9） */
export const FOUNDATION_Y = 0.45;
/** 地基顶面（第 1 层柱站立面） */
export const FOUNDATION_TOP = FOUNDATION_Y + 0.45;
/** 每层总高度 = 柱高 3 + 梁高 0.32 + 板厚 0.24 */
export const FLOOR_STEP = BLD.floorH + BLD.beam + BLD.slabT;
export const TOP_Y = FOUNDATION_TOP + BLD.floors * FLOOR_STEP;

/** 第 f 层柱底 y */
export function floorBase(f: number): number {
  return FOUNDATION_TOP + (f - 1) * FLOOR_STEP;
}
/** 第 f 层柱顶（梁底/板底基准面）y */
export function floorTop(f: number): number {
  return floorBase(f) + BLD.floorH;
}
/** 第 f 层楼面顶（板顶，下一层柱站立面）y */
export function floorDeck(f: number): number {
  return floorTop(f) + BLD.beam + BLD.slabT;
}

function colX(i: number): number {
  // i: 0..3 四角
  return i < 2 ? -BLD.halfX + BLD.col / 2 : BLD.halfX - BLD.col / 2;
}
function colZ(i: number): number {
  return i % 2 === 0 ? -BLD.halfZ + BLD.col / 2 : BLD.halfZ - BLD.col / 2;
}

/** 生成全部施工组件清单（地基 + 5 层 × 11 组件） */
export function buildPlan(): ComponentSpec[] {
  const specs: ComponentSpec[] = [];
  let order = 0;

  // 地基
  specs.push({
    id: 'F0',
    kind: 'foundation',
    floor: 0,
    label: '地基',
    size: [BLD.halfX * 2 + 0.8, 0.9, BLD.halfZ * 2 + 0.8],
    target: [0, FOUNDATION_Y, 0],
    rotationY: 0,
    order: order++,
  });

  for (let f = 1; f <= BLD.floors; f++) {
    const yBot = floorBase(f);
    const yColTop = floorTop(f);
    const yDeck = floorDeck(f);

    // 4 根柱
    for (let i = 0; i < 4; i++) {
      specs.push({
        id: `L${f}-C${i + 1}`,
        kind: 'column',
        floor: f,
        label: `第${f}层 · 柱 C${i + 1}`,
        size: [BLD.col, BLD.floorH, BLD.col],
        target: [colX(i), yBot + BLD.floorH / 2, colZ(i)],
        rotationY: 0,
        order: order++,
      });
    }

    // 4 根梁（2 长 + 2 短，架在柱顶：梁底 = 柱顶）
    const beamH = yColTop + BLD.beam / 2;
    const longLen = BLD.halfX * 2;
    const shortLen = BLD.halfZ * 2;
    const longBeams: ComponentSpec[] = [
      {
        id: `L${f}-B1`, kind: 'beam', floor: f, label: `第${f}层 · 长梁 B1`,
        size: [longLen, BLD.beam, BLD.beam],
        target: [0, beamH, -BLD.halfZ], rotationY: 0, order: order++,
      },
      {
        id: `L${f}-B2`, kind: 'beam', floor: f, label: `第${f}层 · 长梁 B2`,
        size: [longLen, BLD.beam, BLD.beam],
        target: [0, beamH, BLD.halfZ], rotationY: 0, order: order++,
      },
    ];
    const shortBeams: ComponentSpec[] = [
      {
        id: `L${f}-B3`, kind: 'beam', floor: f, label: `第${f}层 · 短梁 B3`,
        size: [BLD.beam, BLD.beam, shortLen],
        target: [-BLD.halfX, beamH, 0], rotationY: Math.PI / 2, order: order++,
      },
      {
        id: `L${f}-B4`, kind: 'beam', floor: f, label: `第${f}层 · 短梁 B4`,
        size: [BLD.beam, BLD.beam, shortLen],
        target: [BLD.halfX, beamH, 0], rotationY: Math.PI / 2, order: order++,
      },
    ];
    specs.push(...longBeams, ...shortBeams);

    // 1 块楼板（放在梁上：板底 = 梁顶）
    specs.push({
      id: `L${f}-S1`,
      kind: 'slab',
      floor: f,
      label: `第${f}层 · 楼板 S1`,
      size: [longLen, BLD.slabT, shortLen],
      target: [0, yColTop + BLD.beam + BLD.slabT / 2, 0],
      rotationY: 0,
      order: order++,
    });

    // 2 面墙（前后，立在楼面顶）
    for (const [wi, wz] of [
      [1, -BLD.halfZ + BLD.wallT / 2],
      [2, BLD.halfZ - BLD.wallT / 2],
    ] as const) {
      specs.push({
        id: `L${f}-W${wi}`,
        kind: 'wall',
        floor: f,
        label: `第${f}层 · 墙 W${wi}`,
        size: [longLen, BLD.wallH, BLD.wallT],
        target: [0, yDeck - BLD.wallH / 2, wz],
        rotationY: 0,
        order: order++,
      });
    }
  }

  return specs.sort((a, b) => a.order - b.order);
}
