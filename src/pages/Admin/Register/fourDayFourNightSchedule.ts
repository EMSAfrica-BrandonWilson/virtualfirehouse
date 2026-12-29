export const FOUR_DAY_FOUR_NIGHT_96_OFF = '(4x12hrs) Day Shifts / 96hrs Off Duty / (4x12hrs) Night Shifts';

export function fourDayFourNightAssignments(daysFromStart: number): { day: number; night: number } {
  const phase = ((daysFromStart % 16) + 16) % 16;
  const day = Math.floor(phase / 4);
  return { day, night: (day + 2) % 4 };
}

export function validFourShiftRotation(count: number, order: number[], names: string[], colors: string[]): boolean {
  return count === 4 && order.length === 4 && new Set(order).size === 4
    && order.every(index => Number.isInteger(index) && index >= 0 && index < 4)
    && names.length === 4 && new Set(names.map(name => name.trim().toLowerCase())).size === 4
    && names.every(name => name.trim().length > 0) && colors.length === 4 && colors.every(Boolean);
}
