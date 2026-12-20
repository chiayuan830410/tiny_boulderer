// 共用型別。座標單位是公尺，x 向右、y 向上，原點在牆面左下角
export interface Vec { x: number; y: number }

export type HoldType = 'jug' | 'edge' | 'crimp' | 'sloper' | 'pinch' | 'pocket' | 'foot';

export interface Hold {
  id: number;
  x: number;
  y: number;
  type: HoldType;
  dir?: number;    // 受力方向（可抓的那一面朝哪裡，度）：0 朝上（預設）、90 朝右、-90 朝左、180 朝下
  start?: boolean; // 起攀點
  top?: boolean;   // Top 點
}

export interface Wall {
  width: number;
  height: number;
  angle: number; // 牆面角度（度）：負的是 slab、0 垂直、正的是外傾
  holds: Hold[];
  color?: number; // 岩點顏色（0～6）
}

export type Limb = 'lh' | 'rh' | 'lf' | 'rf';
export const LIMBS: Limb[] = ['lh', 'rh', 'lf', 'rf'];
export const isHand = (l: Limb): boolean => l === 'lh' || l === 'rh';

export type Contact =
  | { kind: 'hold'; id: number }
  | { kind: 'ground'; x: number }
  | { kind: 'wall'; x: number; y: number } // 貼在沒有岩點的牆面上：踢牆、撐牆、flag
  | { kind: 'free' };

export type Points = Partial<Record<Limb, Vec>>;
