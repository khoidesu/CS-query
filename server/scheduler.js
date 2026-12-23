import cron from 'node-cron';
import { getExamSettings, listAutoAssignLogs, runAutoAssignRound } from './db.js';

const SCHEDULER_TZ = process.env.QUOTA_TIMEZONE || 'Asia/Ho_Chi_Minh';

let activeTask = null;
let activeCronExpr = null;

export function buildCronExpression(intervalHours = 2) {
  const h = Number(intervalHours);
  if (h === 24) return '0 0 * * *';
  if (h === 1) return '0 * * * *';
  if ([2, 3, 4, 6, 8, 12].includes(h)) return `0 */${h} * * *`;
  return '0 */2 * * *';
}

/**
 * Computes the next scheduled fire time for `0 *\/H * * *` in SCHEDULER_TZ.
 */
export function computeNextRunIso(intervalHours = 2, nowDate = new Date()) {
  const step = [1, 2, 3, 4, 6, 8, 12, 24].includes(Number(intervalHours)) ? Number(intervalHours) : 2;

  // Read current wall-clock components in SCHEDULER_TZ
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: SCHEDULER_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(nowDate);

  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = Number(p.value);
  }

  const curHour = map.hour === 24 ? 0 : map.hour;
  const curMin = map.minute;
  const curSec = map.second;

  // Compute remaining seconds to the next multiple of `step` hours on the hour (xx:00:00)
  let nextHour = Math.floor(curHour / step) * step + step;
  const hoursDelta = nextHour - curHour;
  const msUntilNext = ((hoursDelta * 3600) - (curMin * 60) - curSec) * 1000 - nowDate.getMilliseconds();

  return new Date(nowDate.getTime() + Math.max(1000, msUntilNext)).toISOString();
}

export function stopAutoAssignScheduler() {
  if (activeTask) {
    try {
      activeTask.stop();
      if (typeof activeTask.destroy === 'function') activeTask.destroy();
    } catch {
      // ignore
    }
    activeTask = null;
    activeCronExpr = null;
  }
}

export function syncAutoAssignScheduler() {
  stopAutoAssignScheduler();
  const settings = getExamSettings();

  if (!settings.autoAssignEnabled) {
    console.log('[Scheduler] Tự động giao đề định kỳ: ĐANG TẮT');
    return getAutoAssignSchedulerStatus();
  }

  const expr = buildCronExpression(settings.autoAssignIntervalHours);
  if (!cron.validate(expr)) {
    console.error(`[Scheduler] Biểu thức cron không hợp lệ: ${expr}`);
    return getAutoAssignSchedulerStatus();
  }

  activeCronExpr = expr;
  activeTask = cron.schedule(
    expr,
    () => {
      try {
        const curSettings = getExamSettings();
        if (!curSettings.autoAssignEnabled) return;
        const result = runAutoAssignRound({ triggerSource: 'cron' });
        console.log(
          `[Scheduler] Đã tự động giao đề random (${expr} ${SCHEDULER_TZ}) cho ${result.updatedUsersCount} tài khoản, +${result.grantedAttempts} lượt ->`,
          result.distribution
        );
      } catch (err) {
        console.error('[Scheduler] Lỗi khi tự động giao đề:', err.message);
      }
    },
    { timezone: SCHEDULER_TZ }
  );

  const status = getAutoAssignSchedulerStatus();
  console.log(
    `[Scheduler] Đã bật tự động giao đề mỗi ${settings.autoAssignIntervalHours} giờ (${expr} ${SCHEDULER_TZ}) | Đợt kế tiếp: ${status.nextRunAt}`
  );
  return status;
}

export function triggerAutoAssignNow() {
  const result = runAutoAssignRound({ triggerSource: 'manual' });
  return {
    ...result,
    status: getAutoAssignSchedulerStatus(),
  };
}

export function getAutoAssignSchedulerStatus() {
  const settings = getExamSettings();
  const expr = buildCronExpression(settings.autoAssignIntervalHours);
  return {
    enabled: settings.autoAssignEnabled,
    running: Boolean(activeTask),
    intervalHours: settings.autoAssignIntervalHours,
    cronExpression: activeCronExpr || expr,
    timezone: SCHEDULER_TZ,
    nextRunAt: settings.autoAssignEnabled ? computeNextRunIso(settings.autoAssignIntervalHours) : null,
    lastRunAt: settings.autoAssignLastRunAt || null,
    examPool: settings.autoAssignExamPool,
    mode: settings.autoAssignMode,
    grantAttempts: settings.autoAssignGrantAttempts,
    logs: listAutoAssignLogs(15),
  };
}
