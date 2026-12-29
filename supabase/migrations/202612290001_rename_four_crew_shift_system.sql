BEGIN;

UPDATE public."02_admin_shift_system_definitions"
SET system_name = '(4x12hrs) Day Shifts / 96hrs Off Duty / (4x12hrs) Night Shifts'
WHERE system_name = '4(12hrs-Day) / (96hrs-Off) / 4(12hrs-Night)'
  AND NOT EXISTS (
	SELECT 1
	FROM public."02_admin_shift_system_definitions" existing
	WHERE existing.system_name = '(4x12hrs) Day Shifts / 96hrs Off Duty / (4x12hrs) Night Shifts'
  );

COMMIT;
