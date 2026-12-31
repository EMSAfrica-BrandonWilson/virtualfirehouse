BEGIN;

CREATE FUNCTION public.valid_ecc_communications_results(checklist_kind text, check_type text, results jsonb)
RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, public
AS $$
DECLARE
  expected text[];
  item jsonb;
  item_id text;
  seen text[] := ARRAY[]::text[];
BEGIN
  IF checklist_kind = 'portable_radios' THEN
	expected := ARRAY['radio_accounted','battery_charge','transmission','programming','antennas','emergency_alert','base_repeater','audio','radio_backup','assignments'];
	IF check_type = 'weekly' THEN
	  expected := expected || ARRAY['radio_cleaning','spare_batteries','interoperability','inventory','coverage','defects'];
	ELSIF check_type IS DISTINCT FROM 'daily' THEN
	  RETURN false;
	END IF;
  ELSIF checklist_kind = 'telephones' THEN
	expected := ARRAY['dial_tone','calls','hotlines','caller_id','conference','voicemail','telephone_backup','transfer_hold','handsets','line_failures'];
	IF check_type IN ('weekly', 'monthly') THEN
	  expected := expected || ARRAY['speed_dial','directory','voip_battery','satellite_phone','recording','telephone_cleaning','contacts'];
	END IF;
	IF check_type = 'monthly' THEN
	  expected := expected || ARRAY['diagnostic','call_logs','failover','voip_network'];
	ELSIF check_type IS DISTINCT FROM 'daily' AND check_type IS DISTINCT FROM 'weekly' THEN
	  RETURN false;
	END IF;
  ELSE
	RETURN false;
  END IF;
  IF results IS NULL OR jsonb_typeof(results) <> 'array' OR jsonb_array_length(results) <> cardinality(expected) THEN
	RETURN false;
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(results) LOOP
	item_id := item ->> 'id';
	IF jsonb_typeof(item) <> 'object' OR item_id IS NULL OR NOT item_id = ANY(expected) OR item_id = ANY(seen)
	   OR jsonb_typeof(item -> 'checked') IS DISTINCT FROM 'boolean'
	   OR jsonb_typeof(item -> 'label') IS DISTINCT FROM 'string' OR btrim(item ->> 'label') = '' THEN
	  RETURN false;
	END IF;
	IF (item ->> 'checked')::boolean = false AND
	   (jsonb_typeof(item -> 'reason') IS DISTINCT FROM 'string' OR btrim(item ->> 'reason') = '') THEN
	  RETURN false;
	END IF;
	seen := array_append(seen, item_id);
  END LOOP;
  RETURN true;
END;
$$;

CREATE TABLE public.ecc_communications_checklists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checklist_kind text NOT NULL CHECK (checklist_kind IN ('portable_radios', 'telephones')),
  check_type text NOT NULL CHECK (check_type IN ('daily', 'weekly', 'monthly')),
  station_id integer NOT NULL REFERENCES public."02_admin_register_fd3_stations"(id),
  station_name text NOT NULL CHECK (btrim(station_name) <> ''),
  completed_by_staff_id integer NOT NULL REFERENCES public."02_admin_staff_1_registration"(staff_id),
  completed_by_name text NOT NULL CHECK (btrim(completed_by_name) <> ''),
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  results jsonb NOT NULL,
  CHECK (public.valid_ecc_communications_results(checklist_kind, check_type, results))
);

ALTER TABLE public.ecc_communications_checklists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ecc_communications_checklists FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ecc_communications_checklists TO authenticated;
GRANT INSERT (checklist_kind, check_type, station_id, station_name, completed_by_staff_id, completed_by_name, results) ON public.ecc_communications_checklists TO authenticated;
CREATE POLICY "Authenticated users can view communications checklists" ON public.ecc_communications_checklists FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated users can create communications checklists" ON public.ecc_communications_checklists FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

NOTIFY pgrst, 'reload schema';
COMMIT;
