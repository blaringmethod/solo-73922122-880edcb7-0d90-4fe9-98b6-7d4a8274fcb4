/**
 * 固定方向、贯穿切（guillotine）排料可行性求解。
 *
 * 板件方向固定：part.w 必须落在板的水平方向，part.h 落在竖直方向，不允许旋转。
 * 每次裁切贯穿整板，锯缝宽度为 kerf；锯缝可越过板边（修边），因此净尺寸 s
 * 的合法取值范围是 0..板对应边长。
 *
 * 板件数 ≤ 6、边长 ≤ 1200，全部使用整数。
 *
 * 实现要点：
 * - feasible(w,h,mask) 只按“严格子集”的纵切/横切划分递归，天然终止。
 * - minW(mask,h) / minH(mask,w) 利用可行性对宽度/高度的单调性做二分搜索，
 *   二分过程中只查询同 mask 的 feasible，而 feasible 只递归严格子集，无循环依赖。
 * - 全部记忆化。
 */

import type { CutDirection } from './types';

export interface SolverPart {
  w: number;
  h: number;
}

interface BoardSize {
  w: number;
  h: number;
}

/** 不可行标记（边长上限 1200，用更大的值做哨兵） */
export const INF = 0xffff;

export class Packer {
  private parts: SolverPart[];
  readonly kerf: number;
  private readonly n: number;
  private readonly feasibleCache = new Map<string, boolean>();
  private readonly minWCache = new Map<string, number>();
  private readonly minHCache = new Map<string, number>();

  constructor(parts: SolverPart[], kerf: number) {
    this.parts = parts;
    this.kerf = kerf;
    this.n = parts.length;
  }

  get partList(): readonly SolverPart[] {
    return this.parts;
  }

  private key(board: BoardSize, mask: number): string {
    return `${board.w}x${board.h}|${mask}`;
  }

  /** mask 这一组板件，能否用该板以贯穿切方式全部做出。 */
  feasible(board: BoardSize, mask: number): boolean {
    if (mask === 0) return true;
    if (board.w <= 0 || board.h <= 0) return false;
    const k = this.key(board, mask);
    const cached = this.feasibleCache.get(k);
    if (cached !== undefined) return cached;

    const result = this.computeFeasible(board, mask);
    this.feasibleCache.set(k, result);
    return result;
  }

  private computeFeasible(board: BoardSize, mask: number): boolean {
    // 单件：方向固定，放得下即可（先纵切修宽、再横切修高，锯缝可越边）。
    if ((mask & (mask - 1)) === 0) {
      const i = 31 - Math.clz32(mask);
      const p = this.parts[i];
      return p.w <= board.w && p.h <= board.h;
    }

    // 纵切：左、右两条，中间一条锯缝。
    for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
      const other = mask ^ sub;
      if (other === 0) continue;
      const w1 = this.minW(sub, board.h);
      if (w1 === INF) continue;
      const w2 = this.minW(other, board.h);
      if (w2 === INF) continue;
      if (w1 + this.kerf + w2 <= board.w) return true;
    }

    // 横切：下、上两块，中间一条锯缝。
    for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
      const other = mask ^ sub;
      if (other === 0) continue;
      const h1 = this.minH(sub, board.w);
      if (h1 === INF) continue;
      const h2 = this.minH(other, board.w);
      if (h2 === INF) continue;
      if (h1 + this.kerf + h2 <= board.h) return true;
    }

    return false;
  }

  /** 一组板件在高度固定为 h 时所需的最小板宽；不可行返回 INF。 */
  minW(mask: number, h: number): number {
    if (mask === 0) return 0;
    if (h <= 0) return INF;
    const k = `${mask}|${h}`;
    const cached = this.minWCache.get(k);
    if (cached !== undefined) return cached;

    // 任一件超高即不可能（方向固定）。
    let lower = 0;
    for (let i = 0; i < this.n; i++) {
      if (mask & (1 << i)) {
        if (this.parts[i].h > h) {
          this.minWCache.set(k, INF);
          return INF;
        }
        lower = Math.max(lower, this.parts[i].w);
      }
    }

    // 可行性对宽度单调，二分最小整数宽度（板宽上限 1200）。
    if (!this.feasible({ w: 1200, h }, mask)) {
      this.minWCache.set(k, INF);
      return INF;
    }
    let lo = lower;
    let hi = 1200;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.feasible({ w: mid, h }, mask)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    this.minWCache.set(k, lo);
    return lo;
  }

  /** 一组板件在宽度固定为 w 时所需的最小板高；不可行返回 INF。与 minW 对称。 */
  minH(mask: number, w: number): number {
    if (mask === 0) return 0;
    if (w <= 0) return INF;
    const k = `${mask}|${w}`;
    const cached = this.minHCache.get(k);
    if (cached !== undefined) return cached;

    let lower = 0;
    for (let i = 0; i < this.n; i++) {
      if (mask & (1 << i)) {
        if (this.parts[i].w > w) {
          this.minHCache.set(k, INF);
          return INF;
        }
        lower = Math.max(lower, this.parts[i].h);
      }
    }

    if (!this.feasible({ w, h: 1200 }, mask)) {
      this.minHCache.set(k, INF);
      return INF;
    }
    let lo = lower;
    let hi = 1200;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.feasible({ w, h: mid }, mask)) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    this.minHCache.set(k, lo);
    return lo;
  }

  /**
   * 多块余板能否共同做出 mask 这一组板件。
   * 逐板枚举分配（板件数 ≤ 6，DFS + 记忆化剪枝）。
   */
  feasibleAcrossBoards(boards: BoardSize[], mask: number): boolean {
    if (mask === 0) return true;
    if (boards.length === 0) return false;

    // 快速剪枝：任何单件在所有板上都放不下，直接失败。
    for (let i = 0; i < this.n; i++) {
      if (!(mask & (1 << i))) continue;
      const p = this.parts[i];
      const fitsSomewhere = boards.some((b) => p.w <= b.w && p.h <= b.h);
      if (!fitsSomewhere) return false;
    }

    const seen = new Set<string>();
    const dfs = (boardIdx: number, remaining: number): boolean => {
      if (remaining === 0) return true;
      if (boardIdx === boards.length) return false;
      const tag = `${boardIdx}|${remaining}`;
      if (seen.has(tag)) return false;

      const board = boards[boardIdx];
      // 枚举放在当前板上的非空子集。
      for (let sub = remaining; sub > 0; sub = (sub - 1) & remaining) {
        if (!this.feasible(board, sub)) continue;
        if (dfs(boardIdx + 1, remaining ^ sub)) return true;
      }
      // 当前板不分配任何板件。
      if (dfs(boardIdx + 1, remaining)) return true;

      seen.add(tag);
      return false;
    };
    return dfs(0, mask);
  }

  /**
   * 多块余板能否共同做出 remainingMask 这一组板件，且强制
   * forcedMask 这组板件（非空）由 boards[forcedIdx] 承担。
   *
   * 用于刻度判定：所选板件必须从基准边一侧的净料做出，而其余待领件
   * 可以分到切后两侧（基准边侧净料、另一侧余料）和手头其他余板，
   * 每件只在 mask 中出现一次，天然满足“每件只分配一次”。
   *
   * 关键点：同一块板上 forcedMask 与后来分配给它的其余件会作为一个
   * 整体一次性交给 feasible 判定（贯穿切排料，含锯缝），不会把已经
   * 被强制件占掉的料重复计算。
   */
  feasibleWithForcedBoard(
    boards: BoardSize[],
    forcedIdx: number,
    forcedMask: number,
    remainingMask: number,
  ): boolean {
    if (forcedMask === 0 || (forcedMask & remainingMask) !== forcedMask) return false;
    if (!this.feasible(boards[forcedIdx], forcedMask)) return false;
    const rest = remainingMask ^ forcedMask;
    if (rest === 0) return true;

    const seen = new Set<string>();
    const dfs = (boardIdx: number, remaining: number): boolean => {
      if (remaining === 0) return true;
      if (boardIdx === boards.length) return false;
      const tag = `${boardIdx}|${remaining}`;
      if (seen.has(tag)) return false;

      const board = boards[boardIdx];
      if (boardIdx === forcedIdx) {
        // 强制板：把任意其余件子集与 forcedMask 合并后整体判定，保证同板料不重复占用。
        for (let add = remaining; ; add = (add - 1) & remaining) {
          const sub = forcedMask | add;
          if (this.feasible(board, sub) && dfs(boardIdx + 1, remaining ^ add)) return true;
          if (add === 0) break;
        }
      } else {
        // 普通板：枚举分配给它的非空子集，或整块不参与。
        for (let sub = remaining; sub > 0; sub = (sub - 1) & remaining) {
          if (this.feasible(board, sub) && dfs(boardIdx + 1, remaining ^ sub)) return true;
        }
        if (dfs(boardIdx + 1, remaining)) return true;
      }

      seen.add(tag);
      return false;
    };
    return dfs(0, rest);
  }
}

export interface ScaleRange {
  from: number;
  to: number;
}

/**
 * 计算在某块板上，选定板件与切向时，全部可行整数刻度（基准边净尺寸 s）。
 *
 * 规则（木工用法）：
 * 1. 所选板件必须从基准边一侧的净料做出（方向固定）；
 * 2. 下锯后，其余待领件可分到切后两侧（基准边侧净料、另一侧余料）
 *    以及手头其他余板，每件只分配一次；
 * 3. 锯缝宽度独立计损，锯缝越过板边（修边）时只计实际留下的料：
 *    另一侧净尺寸 = 板边长 − 锯缝 − s，非正即不产生余板；
 * 4. s 取 0..板边长 的全部整数，逐一判定，连续刻度由 mergeRanges 合并显示。
 *
 * 刻度计算与实切登记（state.applyCut）采用同一条锯缝规则。
 */
export function computeScales(
  packer: Packer,
  board: BoardSize,
  allBoards: BoardSize[],
  partIndex: number,
  remainingMask: number,
  direction: CutDirection,
): number[] {
  const partBit = 1 << partIndex;
  if (!(remainingMask & partBit)) return [];
  const otherBoards = allBoards.filter((b) => b !== board);
  const part = packer.partList[partIndex];
  const scales: number[] = [];

  if (direction === 'V') {
    // s = 基准边（左侧）净宽；右侧净宽 = w - kerf - s（非正即锯缝越过板边，不留右板）。
    for (let s = 0; s <= board.w; s++) {
      // 基准边一侧必须容得下所选板件（s=0 时净宽为 0，自然不满足）。
      if (s < part.w || board.h < part.h) continue;
      const keptBoard: BoardSize = { w: s, h: board.h };
      const rightW = board.w - packer.kerf - s;
      const boardsAfterCut: BoardSize[] = [
        keptBoard,
        ...(rightW > 0 ? [{ w: rightW, h: board.h }] : []),
        ...otherBoards,
      ];
      // 所选板件强制由基准边侧净料承担；其余板件在切后两侧与其他余板间分配。
      if (!packer.feasibleWithForcedBoard(boardsAfterCut, 0, partBit, remainingMask)) continue;
      scales.push(s);
    }
  } else {
    // s = 基准边（下侧）净高；上侧净高 = h - kerf - s（非正即不留上板）。
    for (let s = 0; s <= board.h; s++) {
      if (s < part.h || board.w < part.w) continue;
      const keptBoard: BoardSize = { w: board.w, h: s };
      const topH = board.h - packer.kerf - s;
      const boardsAfterCut: BoardSize[] = [
        keptBoard,
        ...(topH > 0 ? [{ w: board.w, h: topH }] : []),
        ...otherBoards,
      ];
      if (!packer.feasibleWithForcedBoard(boardsAfterCut, 0, partBit, remainingMask)) continue;
      scales.push(s);
    }
  }

  return scales;
}

/** 把连续整数刻度合并成不相连的闭区间。 */
export function mergeRanges(scales: number[]): ScaleRange[] {
  if (scales.length === 0) return [];
  const sorted = [...scales].sort((a, b) => a - b);
  const ranges: ScaleRange[] = [];
  let from = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    const v = sorted[i];
    if (v === prev + 1) {
      prev = v;
    } else {
      ranges.push({ from, to: prev });
      from = v;
      prev = v;
    }
  }
  ranges.push({ from, to: prev });
  return ranges;
}
