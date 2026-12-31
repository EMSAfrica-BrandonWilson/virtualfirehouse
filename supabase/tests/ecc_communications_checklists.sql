DO $$
DECLARE
  radio_daily text[] := ARRAY['radio_accounted','battery_charge','transmission','programming','antennas','emergency_alert','base_repeater','audio','radio_backup','assignments'];
  radio_weekly text[] := ARRAY['radio_cleaning','spare_batteries','interoperability','inventory','coverage','defects'];
  phone_daily text[] := ARRAY['dial_tone','calls','hotlines','caller_id','conference','voicemail','telephone_backup','transfer_hold','handsets','line_failures'];
  phone_weekly text[] := ARRAY['speed_dial','directory','voip_battery','satellite_phone','recording','telephone_cleaning','contacts'];
  phone_monthly text[] := ARRAY['diagnostic','call_logs','failover','voip_network'];
  sample jsonb;
BEGIN
  SELECT jsonb_agg(jsonb_build_object('id', id, 'label', id, 'checked', true, 'reason', NULL)) INTO sample FROM unnest(radio_daily) id;
  IF NOT public.valid_ecc_communications_results('portable_radios', 'daily', sample) OR public.valid_ecc_communications_results('telephones', 'daily', sample) THEN
	RAISE EXCEPTION 'Radio daily validation failed';
  END IF;
  IF public.valid_ecc_communications_results('portable_radios', 'monthly', sample) OR public.valid_ecc_communications_results('portable_radios', NULL, sample) THEN
	RAISE EXCEPTION 'Invalid radio frequency accepted';
  END IF;
  IF public.valid_ecc_communications_results('portable_radios', 'daily', jsonb_set(sample, '{0,checked}', 'false')) THEN
	RAISE EXCEPTION 'Missing reason accepted';
  END IF;
  SELECT jsonb_agg(jsonb_build_object('id', id, 'label', id, 'checked', true, 'reason', NULL)) INTO sample FROM unnest(radio_daily || radio_weekly) id;
  IF NOT public.valid_ecc_communications_results('portable_radios', 'weekly', sample) THEN RAISE EXCEPTION 'Radio weekly validation failed'; END IF;
  SELECT jsonb_agg(jsonb_build_object('id', id, 'label', id, 'checked', true, 'reason', NULL)) INTO sample FROM unnest(phone_daily) id;
  IF NOT public.valid_ecc_communications_results('telephones', 'daily', sample) THEN RAISE EXCEPTION 'Telephone daily validation failed'; END IF;
  SELECT jsonb_agg(jsonb_build_object('id', id, 'label', id, 'checked', true, 'reason', NULL)) INTO sample FROM unnest(phone_daily || phone_weekly) id;
  IF NOT public.valid_ecc_communications_results('telephones', 'weekly', sample) THEN RAISE EXCEPTION 'Telephone weekly validation failed'; END IF;
  SELECT jsonb_agg(jsonb_build_object('id', id, 'label', id, 'checked', true, 'reason', NULL)) INTO sample FROM unnest(phone_daily || phone_weekly || phone_monthly) id;
  IF NOT public.valid_ecc_communications_results('telephones', 'monthly', sample) THEN RAISE EXCEPTION 'Telephone monthly validation failed'; END IF;
  IF public.valid_ecc_communications_results('telephones', 'monthly', jsonb_set(sample, '{0,id}', sample->1->'id')) THEN RAISE EXCEPTION 'Duplicate check accepted'; END IF;
  IF has_column_privilege('authenticated', 'public.ecc_communications_checklists', 'completed_at', 'INSERT') THEN RAISE EXCEPTION 'Client can insert completion time'; END IF;
  IF NOT has_column_privilege('authenticated', 'public.ecc_communications_checklists', 'checklist_kind', 'INSERT') THEN RAISE EXCEPTION 'Client cannot insert checklist'; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid = 'public.ecc_communications_checklists'::regclass AND relrowsecurity) THEN RAISE EXCEPTION 'RLS is disabled'; END IF;
END;
$$;
