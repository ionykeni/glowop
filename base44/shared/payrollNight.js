import { addDays, localDateOf, localToUtcMs } from './workScheduleReport.js';

export function nightMinutes(startMs, endMs, a) {
  let total = 0;
  for (let d = addDays(localDateOf(startMs), -1); d <= localDateOf(endMs); d = addDays(d, 1)) {
    const ws = localToUtcMs(d, a.night_rule_start);
    const we = localToUtcMs(a.night_rule_end <= a.night_rule_start ? addDays(d, 1) : d, a.night_rule_end);
    total += Math.max(0, Math.min(endMs, we) - Math.max(startMs, ws));
  }
  return total / 60_000;
}

export const nightRuleReady = (a) => a.night_rule_review_status === 'DOCUMENTED_AND_REVIEWED' && a.night_rule_start && a.night_rule_end && a.night_rule_min_minutes > 0;