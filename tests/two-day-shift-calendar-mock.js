const definition = {
  system_name: '(2x12hrs) Day / (2x12hrs) Night / 48hrs Off]',
  number_of_shifts: 3,
  start_date: '2026-12-21',
  start_time: '07:00:00',
  shift_names: ['Green Shift', 'Blue Shift', 'Red Shift'],
  rotation_order: [0, 1, 2],
  shift_colors: ['#008000', '#1177BB', '#DC3545'],
  active: false
};

const fourDayDefinition = {
  system_name: '(4x12hrs) Day Shifts / 96hrs Off Duty / (4x12hrs) Night Shifts',
  number_of_shifts: 4,
  start_date: '2026-12-31',
  start_time: '07:00:00',
  duration_hours: 12,
  shift_names: ['Blue Shift', 'Green Shift', 'Red Shift', 'Yellow Shift'],
  rotation_order: [0, 1, 3, 2],
  shift_colors: ['#1177BB', '#008000', '#DC3545', '#FFD700'],
  active: false
};

export const supabase = {
  from(table) {
    const selected = location.pathname === '/__four-day-test' ? fourDayDefinition : definition;
    const result = { data: table === '02_admin_shift_system_definitions' ? [selected] : [], error: null };
    const query = {
      select() { return this; },
      eq() { return this; },
      gte() { return this; },
      lte() { return this; },
      order() { return this; },
      limit() { return this; },
      not() { return this; },
      then(resolve) { return Promise.resolve(result).then(resolve); }
    };
    return query;
  }
};
