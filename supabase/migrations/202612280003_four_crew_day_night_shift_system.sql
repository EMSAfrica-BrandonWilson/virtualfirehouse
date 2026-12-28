BEGIN;

-- Deploy the matching four-crew calendar code before making this definition available.
-- Keep the existing default and active systems unchanged.
INSERT INTO public."02_admin_shift_system_definitions"
  (system_name, number_of_shifts, start_date, start_time, duration_hours, shift_names, rotation_order, shift_colors, active, is_default)
SELECT
  '4(12hrs-Day) / (96hrs-Off) / 4(12hrs-Night)', 4, DATE '2027-01-01', TIME '07:00', 12,
  ARRAY['Blue Shift', 'Green Shift', 'Red Shift', 'Yellow Shift'], ARRAY[0, 2, 1, 3],
  ARRAY['#1177BB', '#008000', '#DC3545', '#FFD700'], false, false
WHERE NOT EXISTS (
  SELECT 1 FROM public."02_admin_shift_system_definitions"
  WHERE system_name = '4(12hrs-Day) / (96hrs-Off) / 4(12hrs-Night)'
);

COMMIT;
