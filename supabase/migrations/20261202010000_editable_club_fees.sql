ALTER TABLE public.organization_applications
  DROP CONSTRAINT IF EXISTS organization_applications_pas_fee_check;

ALTER TABLE public.organizations
  DROP CONSTRAINT IF EXISTS organizations_pas_fee_check;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organization_applications_pas_fee_positive_check'
      AND conrelid = 'public.organization_applications'::regclass
  ) THEN
    ALTER TABLE public.organization_applications
      ADD CONSTRAINT organization_applications_pas_fee_positive_check
      CHECK (
        NOT public.is_presidential_award_scheme(name)
        OR membership_fee > 0
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organizations_membership_fee_check'
      AND conrelid = 'public.organizations'::regclass
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_membership_fee_check
      CHECK (membership_fee >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organizations_pas_fee_positive_check'
      AND conrelid = 'public.organizations'::regclass
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_pas_fee_positive_check
      CHECK (
        NOT public.is_presidential_award_scheme(name)
        OR membership_fee > 0
      );
  END IF;
END;
$$;

DROP TRIGGER IF EXISTS club_membership_applications_pas_fee
  ON public.club_membership_applications;

DROP FUNCTION IF EXISTS public.enforce_pas_registration_amount();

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

REVOKE ALL ON FUNCTION public.update_organization_payment_settings(uuid, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_organization_payment_settings(uuid, numeric, text) TO authenticated;
