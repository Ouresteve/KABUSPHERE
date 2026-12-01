CREATE OR REPLACE FUNCTION public.is_presidential_award_scheme(p_name text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT lower(coalesce(p_name, '')) LIKE '%presidential award%'
    OR lower(coalesce(p_name, '')) LIKE '%president''s award%'
    OR lower(coalesce(p_name, '')) LIKE '%president’s award%'
    OR lower(coalesce(p_name, '')) LIKE '%presidents award%'
    OR coalesce(p_name, '') ~* '(^|[^a-z])(pa|pas)([^a-z]|$)';
$$;

ALTER TABLE public.organization_applications
  ADD COLUMN IF NOT EXISTS membership_fee numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_instructions text NOT NULL DEFAULT '';

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS membership_fee numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_instructions text NOT NULL DEFAULT '';

ALTER TABLE public.organization_badges
  ADD COLUMN IF NOT EXISTS image_url text;

UPDATE public.organization_applications
  SET membership_fee = 500
  WHERE public.is_presidential_award_scheme(name)
    AND membership_fee IS DISTINCT FROM 500;

UPDATE public.organizations
  SET membership_fee = 500
  WHERE public.is_presidential_award_scheme(name)
    AND membership_fee IS DISTINCT FROM 500;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organization_applications_membership_fee_check'
  ) THEN
    ALTER TABLE public.organization_applications
      ADD CONSTRAINT organization_applications_membership_fee_check
      CHECK (membership_fee >= 0);
  END IF;

END;
$$;

CREATE OR REPLACE FUNCTION public.review_club_application(
  p_application_id uuid,
  p_approved boolean,
  p_review_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_application public.organization_applications%ROWTYPE;
  v_organization_id uuid;
  v_slug text;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only a platform administrator can review club applications'
      USING errcode = '42501';
  END IF;

  SELECT *
    INTO v_application
    FROM public.organization_applications
    WHERE id = p_application_id
    FOR UPDATE;

  IF NOT FOUND OR v_application.status <> 'pending' THEN
    RAISE EXCEPTION 'This club application is no longer pending'
      USING errcode = 'P0002';
  END IF;

  IF p_approved THEN
    IF v_application.membership_fee > 0
       AND length(trim(coalesce(v_application.payment_instructions, ''))) < 5 THEN
      RAISE EXCEPTION 'Add valid payment instructions before approving a fee-based club'
        USING errcode = '22023';
    END IF;

    v_slug := trim(both '-' from lower(regexp_replace(v_application.name, '[^a-zA-Z0-9]+', '-', 'g')));
    IF v_slug = '' THEN
      v_slug := 'club';
    END IF;
    v_slug := v_slug || '-' || left(v_application.id::text, 8);

    INSERT INTO public.organizations (
      campus_id, name, slug, category, description, logo_url,
      membership_fee, payment_instructions, created_by
    )
    VALUES (
      v_application.campus_id,
      v_application.name,
      v_slug,
      v_application.category,
      v_application.description,
      v_application.logo_url,
      v_application.membership_fee,
      coalesce(v_application.payment_instructions, ''),
      v_application.applicant_id
    )
    RETURNING id INTO v_organization_id;

    INSERT INTO public.organization_memberships (
      organization_id, user_id, role, status, reviewed_by, reviewed_at,
      role_assigned_by, role_assigned_at
    )
    VALUES (
      v_organization_id, v_application.applicant_id, 'club_admin', 'active',
      (SELECT auth.uid()), now(), (SELECT auth.uid()), now()
    );
  END IF;

  UPDATE public.organization_applications
    SET status = CASE WHEN p_approved THEN 'approved' ELSE 'rejected' END,
        review_note = nullif(trim(coalesce(p_review_note, '')), ''),
        reviewed_by = (SELECT auth.uid()),
        reviewed_at = now()
    WHERE id = p_application_id;

  RETURN v_organization_id;
END;
$$;

DROP FUNCTION IF EXISTS public.create_school_badge(uuid, text, text, text, text);

CREATE FUNCTION public.create_school_badge(
  p_campus_id uuid,
  p_school_name text,
  p_name text,
  p_description text,
  p_color text,
  p_image_url text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_school_id uuid;
  v_slug text;
  v_badge_id uuid;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only a platform administrator can create school badges'
      USING errcode = '42501';
  END IF;

  IF length(trim(coalesce(p_school_name, ''))) NOT BETWEEN 2 AND 100
     OR length(trim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 40
     OR length(trim(coalesce(p_description, ''))) > 200
     OR p_color NOT IN ('blue', 'green', 'purple', 'amber', 'rose') THEN
    RAISE EXCEPTION 'Check the school badge details'
      USING errcode = '22023';
  END IF;

  IF p_image_url IS NOT NULL
     AND p_image_url !~ '^https://res\.cloudinary\.com/[A-Za-z0-9_-]+/image/upload/' THEN
    RAISE EXCEPTION 'The school badge image URL is invalid'
      USING errcode = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.campuses c WHERE c.id = p_campus_id) THEN
    RAISE EXCEPTION 'Campus not found'
      USING errcode = 'P0002';
  END IF;

  v_slug := trim(both '-' from lower(regexp_replace(trim(p_school_name), '[^a-zA-Z0-9]+', '-', 'g')));
  INSERT INTO public.campus_schools (campus_id, name, slug)
  VALUES (p_campus_id, trim(p_school_name), coalesce(nullif(v_slug, ''), 'school'))
  ON CONFLICT (campus_id, slug) DO NOTHING;

  SELECT s.id
    INTO v_school_id
    FROM public.campus_schools s
    WHERE s.campus_id = p_campus_id
      AND s.slug = coalesce(nullif(v_slug, ''), 'school');

  INSERT INTO public.organization_badges (
    kind, campus_id, school_id, name, description, color, image_url, created_by
  )
  VALUES (
    'school', p_campus_id, v_school_id, trim(p_name),
    trim(coalesce(p_description, '')), p_color, p_image_url, (SELECT auth.uid())
  )
  RETURNING id INTO v_badge_id;

  RETURN v_badge_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_school_badge(
  p_badge_id uuid,
  p_visible boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in to manage your school badge'
      USING errcode = '42501';
  END IF;

  IF p_visible IS NULL THEN
    RAISE EXCEPTION 'Choose whether to display this badge'
      USING errcode = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organization_badges b
    WHERE b.id = p_badge_id
      AND b.kind = 'school'
      AND b.is_active
  ) THEN
    RAISE EXCEPTION 'This school badge is unavailable'
      USING errcode = 'P0002';
  END IF;

  IF p_visible THEN
    DELETE FROM public.user_badges ub
      USING public.organization_badges b
      WHERE ub.user_id = v_user_id
        AND b.id = ub.badge_id
        AND b.kind = 'school'
        AND ub.badge_id <> p_badge_id;

    INSERT INTO public.user_badges (user_id, badge_id, awarded_by, is_visible)
    VALUES (v_user_id, p_badge_id, NULL, true)
    ON CONFLICT (user_id, badge_id) DO UPDATE
      SET awarded_by = NULL,
          is_visible = true;
  ELSE
    DELETE FROM public.user_badges
      WHERE user_id = v_user_id
        AND badge_id = p_badge_id;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_organization_payment_settings(
  p_organization_id uuid,
  p_membership_fee numeric,
  p_payment_instructions text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_club_name text;
  v_instructions text := trim(coalesce(p_payment_instructions, ''));
BEGIN
  IF NOT public.is_club_membership_approver(p_organization_id) THEN
    RAISE EXCEPTION 'Only a club administrator or platform administrator can edit payment settings'
      USING errcode = '42501';
  END IF;

  IF p_membership_fee IS NULL OR p_membership_fee < 0 THEN
    RAISE EXCEPTION 'Membership fee must be zero or more'
      USING errcode = '22023';
  END IF;

  SELECT o.name
    INTO v_club_name
    FROM public.organizations o
    WHERE o.id = p_organization_id
      AND o.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This club is unavailable for editing'
      USING errcode = 'P0002';
  END IF;

  IF public.is_presidential_award_scheme(v_club_name)
     AND p_membership_fee <= 0 THEN
    RAISE EXCEPTION 'A Presidential Award Scheme club must have a positive registration fee'
      USING errcode = '22023';
  END IF;

  IF p_membership_fee > 0 AND length(v_instructions) < 5 THEN
    RAISE EXCEPTION 'Add valid payment instructions for a fee-based club'
      USING errcode = '22023';
  END IF;

  UPDATE public.organizations
    SET membership_fee = p_membership_fee,
        payment_instructions = CASE WHEN p_membership_fee > 0 THEN v_instructions ELSE '' END
    WHERE id = p_organization_id
      AND status = 'active';
END;
$$;

REVOKE ALL ON FUNCTION public.create_school_badge(uuid, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_school_badge(uuid, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.toggle_school_badge(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.toggle_school_badge(uuid, boolean) TO authenticated;

REVOKE ALL ON FUNCTION public.update_organization_payment_settings(uuid, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_organization_payment_settings(uuid, numeric, text) TO authenticated;
