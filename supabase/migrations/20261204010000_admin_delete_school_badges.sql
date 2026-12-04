CREATE OR REPLACE FUNCTION public.delete_school_badge(p_badge_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only a platform administrator can delete school badges'
      USING errcode = '42501';
  END IF;

  DELETE FROM public.organization_badges
    WHERE id = p_badge_id
      AND kind = 'school';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'School badge not found'
      USING errcode = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_school_badge(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_school_badge(uuid) TO authenticated;
