CREATE OR REPLACE FUNCTION public.get_member_public_profile(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_profile record;
  v_phone_digits text;
  v_whatsapp_phone text;
  v_badges jsonb;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'Sign in to view member profiles'
      USING errcode = '42501';
  END IF;

  SELECT p.id, p.full_name, p.course, p.year, p.avatar_url, p.whatsapp_number
    INTO v_profile
    FROM public.profiles p
    WHERE p.id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member profile not found'
      USING errcode = 'P0002';
  END IF;

  v_phone_digits := regexp_replace(coalesce(v_profile.whatsapp_number, ''), '[^0-9]', '', 'g');
  IF v_phone_digits <> '' THEN
    IF left(v_phone_digits, 3) = '254' THEN
      v_whatsapp_phone := v_phone_digits;
    ELSIF left(v_phone_digits, 1) = '0' THEN
      v_whatsapp_phone := '254' || substr(v_phone_digits, 2);
    ELSE
      v_whatsapp_phone := v_phone_digits;
    END IF;
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'is_visible', true,
        'badge', jsonb_build_object(
          'id', b.id,
          'name', b.name,
          'color', b.color,
          'kind', b.kind,
          'image_url', b.image_url
        )
      )
      ORDER BY b.name
    ),
    '[]'::jsonb
  )
    INTO v_badges
    FROM public.user_badges ub
    JOIN public.organization_badges b ON b.id = ub.badge_id
    WHERE ub.user_id = p_user_id
      AND ub.is_visible
      AND b.is_active;

  RETURN jsonb_build_object(
    'id', v_profile.id,
    'full_name', coalesce(nullif(trim(v_profile.full_name), ''), 'Kabarak student'),
    'course', nullif(trim(coalesce(v_profile.course, '')), ''),
    'year', nullif(trim(coalesce(v_profile.year::text, '')), ''),
    'avatar_url', v_profile.avatar_url,
    'whatsapp_url', CASE
      WHEN v_whatsapp_phone IS NULL THEN NULL
      ELSE 'https://wa.me/' || v_whatsapp_phone
    END,
    'badges', v_badges
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_member_public_profile(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_member_public_profile(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_member_public_profile(uuid) TO authenticated;
