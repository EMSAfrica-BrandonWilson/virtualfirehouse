BEGIN;

LOCK TABLE public."02_admin_shift_system_definitions" IN SHARE ROW EXCLUSIVE MODE;

DO $$
DECLARE
  matched integer;
BEGIN
  UPDATE public."02_admin_shift_system_definitions"
  SET start_date = DATE '2026-12-31',
	  rotation_order = ARRAY[0, 1, 3, 2]
  WHERE system_name = '(4x12hrs) Day Shifts / 96hrs Off Duty / (4x12hrs) Night Shifts'
	AND number_of_shifts = 4
	AND start_time = TIME '07:00'
	AND duration_hours = 12
	AND shift_names = ARRAY['Blue Shift', 'Green Shift', 'Red Shift', 'Yellow Shift']
	AND ((start_date = DATE '2027-01-01' AND rotation_order = ARRAY[0, 2, 1, 3])
	  OR (start_date = DATE '2026-12-31' AND rotation_order = ARRAY[0, 1, 3, 2]));
  GET DIAGNOSTICS matched = ROW_COUNT;
  IF matched <> 1 THEN
	RAISE EXCEPTION 'Expected exactly one unchanged four-crew schedule; no changes applied';
  END IF;
END;
$$;

COMMIT;
