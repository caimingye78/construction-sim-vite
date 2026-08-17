# Autonomous Construction — 5-Story Site

3D 建筑施工模拟：自主工地逐组件搭建五层楼，含塔吊吊装、材料运输卡车、紧固机器人
和 Rapier 物理结构验证。渲染优先 WebGPU，自动回退 WebGL。

## 运行

```bash
cd /Users/abcxyz/Documents/construction-sim
export PATH="$HOME/.nvm/versions/node/v22.19.0/bin:$PATH"

npm run dev      # 开发服务器（当前运行在 http://localhost:5199）
npm run build    # 类型检查 + 生产构建（dist/）
npm run preview  # 预览生产构建
```

## 玩法 / 操作

| 控制 | 说明 |
|---|---|
| 鼠标拖拽 / 滚轮 | 环绕视角 + 缩放（OrbitControls） |
| ⏸ 暂停 / 继续 | 暂停施工 |
| 1× / 2× / 4× | 施工速度 |
| 🎥 追踪吊钩 | 相机自动跟随吊钩/机器人 |
| ↺ 重置 | 重新开始 |

## 施工流程（每组件循环）

1. **🚚 材料运输** — 卡车从场外开进料场卸料（每 3 个组件补一趟）
2. **🏗️ 塔吊吊装** — 吊钩取料 → 提升 → 回转 → 下落就位（塔吊带回转，覆盖半径 21m）
3. **🔩 落位 + 物理稳定** — 组件释放为动态刚体，Rapier 模拟重力落位；偏差过大自动重吊
4. **🤖 紧固机器人** — 机器人到连接点做紧固动画，完成后组件固定为结构一部分
5. **✅ 结构验证** — 每层全部组件装完，检查位置公差（< 0.25m），通过后进入下一层

## 建筑规格

- 5 层 × 每层 11 组件（4 柱 + 4 梁 + 1 楼板 + 2 墙）+ 1 地基 = **56 个组件**
- 层高 3m，楼面厚 0.56m，总高 ≈ 18.7m
- 塔吊：塔身 28m，臂长 22m，吊装安全高度 24m

## 技术栈

- **Three.js 0.185** — WebGPURenderer（`navigator.gpu` 不可用时回退 WebGLRenderer）
- **Rapier 0.20**（`@dimforge/rapier3d-compat`）— 组件落位物理 + 结构验证
- Vite 8 + TypeScript 5.9

## 代码结构

```
src/
├── main.ts            # 入口：渲染器/场景/相机/灯光/UI/动画循环
├── sim.ts             # 施工调度状态机（阶段机 + 验证逻辑）
├── building.ts        # 建筑参数与 56 组件安装清单
├── entities.ts        # 塔吊（回转+吊钩）/ 卡车 / 紧固机器人
├── physics.ts         # Rapier 封装（刚体/碰撞/固定/位置同步）
├── geometry.ts        # 组件几何工厂（材质/边缘线框/地面/料场标记）
├── types.ts           # 共享类型
└── style.css          # HUD 样式
```
