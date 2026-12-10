// 艾宾浩斯复习间隔（天）：第 1 次复习在学完后的第 2 天，之后逐步拉长
export const INTERVALS = [1, 2, 4, 7, 15, 30];
export const DAY = 24 * 60 * 60 * 1000;

// 完成一次复习后，按「实际完成时间」生成下一次复习
// - 提前完成：以原定时间为基准，不把计划往前拉
// - 延后完成：以实际完成时间为基准顺延，避免计划越积越紧
export function nextDue(stage, dueAt, completedAt) {
  const nextStage = stage + 1;
  if (nextStage >= INTERVALS.length) return null;
  const base = Math.max(completedAt, dueAt);
  return base + INTERVALS[nextStage] * DAY;
}
