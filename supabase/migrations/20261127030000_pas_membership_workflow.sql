-- PAS membership workflow: atomic applications and role-separated decisions.

ALTER TABLE public.organization_memberships
  DROP CONSTRAINT IF EXISTS organization_memberships_role_check;

ALTER TABLE public.organization_memberships
  ADD CONSTRAINT organization_memberships_role_check
  CHECK (role IN (
    'member',
    'administrator',
    'treasurer',
    'secretary',
    'manager',
    'owner',
    'club_admin',
    'membership_manager',
    'event_manager'
  ));

ALTER TABLE public.club_membership_applications
  ADD COLUMN IF NOT EXISTS membership_fee_snapshot numeric(12,2);

UPDATE public.club_membership_applications a
  SET membership_fee_snapshot = coalesce(o.membership_fee, 0)
  FROM public.organizations o
  WHERE o.id = a.organization_id
    AND a.membership_fee_snapshot IS NULL;

ALTER TABLE public.club_membership_applications
  ALTER COLUMN membership_fee_snapshot SET DEFAULT 0,
  ALTER COLUMN membership_fee_snapshot SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'club_membership_applications_fee_snapshot_check'
  ) THEN
    ALTER TABLE public.club_membership_applications
      ADD CONSTRAINT club_membership_applications_fee_snapshot_check
      CHECK (membership_fee_snapshot >= 0);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.is_club_officer(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships m
      WHERE m.organization_id = p_organization_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN (
          'administrator', 'treasurer', 'secretary', 'manager', 'owner',
          'club_admin', 'membership_manager', 'event_manager'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.is_club_treasurer(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships m
      WHERE m.organization_id = p_organization_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role = 'treasurer'
    );
$$;

CREATE OR REPLACE FUNCTION public.is_club_membership_approver(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_platform_admin()
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships m
      WHERE m.organization_id = p_organization_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN ('administrator', 'owner', 'club_admin', 'membership_manager')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_organization_manager(p_organization_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.is_club_membership_approver(p_organization_id);
$$;

CREATE OR REPLACE FUNCTION public.get_club_manage_data(p_slug text)
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org_id uuid;
  v_caller_role text;
  v_result json;
BEGIN
  SELECT o.id
    INTO v_org_id
    FROM public.organizations o
    WHERE o.slug = p_slug
      AND o.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Club not found' USING errcode = 'P0002';
  END IF;

  IF NOT public.is_platform_admin() THEN
    SELECT m.role
      INTO v_caller_role
      FROM public.organization_memberships m
      WHERE m.organization_id = v_org_id
        AND m.user_id = (SELECT auth.uid())
        AND m.status = 'active'
        AND m.role IN (
          'administrator', 'treasurer', 'secretary', 'manager', 'owner',
          'club_admin', 'membership_manager', 'event_manager'
        )
      LIMIT 1;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'You do not manage this club' USING errcode = '42501';
    END IF;
  ELSE
    v_caller_role := 'platform_admin';
  END IF;

  SELECT json_build_object(
    'club', (
      SELECT json_build_object(
        'id', o.id,
        'name', o.name,
        'slug', o.slug,
        'category', o.category,
        'description', o.description,
        'logo_url', o.logo_url,
        'membership_fee', o.membership_fee
      )
      FROM public.organizations o
      WHERE o.id = v_org_id
    ),
    'caller_role', v_caller_role,
    'pending_requests', (
      SELECT coalesce(
        json_agg(
          json_build_object(
            'user_id', m.user_id,
            'full_name', coalesce(p.full_name, 'Kabarak student'),
            'requested_at', m.requested_at,
            'badges', coalesce(
              (
                SELECT jsonb_agg(
                  jsonb_build_object(
                    'is_visible', true,
                    'badge', jsonb_build_object(
                      'name', b.name,
                      'color', b.color,
                      'kind', b.kind
                    )
                  )
                  ORDER BY b.name
                )
                FROM public.user_badges ub
                JOIN public.organization_badges b ON b.id = ub.badge_id
                WHERE ub.user_id = m.user_id
                  AND ub.is_visible
                  AND b.is_active
              ),
              '[]'::jsonb
            )
          )
          ORDER BY m.requested_at
        ),
        '[]'::json
      )
      FROM public.organization_memberships m
      LEFT JOIN public.profiles p ON p.id = m.user_id
      WHERE m.organization_id = v_org_id
        AND m.status = 'pending'
    ),
    'active_members', (
      SELECT coalesce(
        json_agg(
          json_build_object(
            'user_id', m.user_id,
            'full_name', coalesce(p.full_name, 'Kabarak student'),
            'role', m.role
          )
          ORDER BY coalesce(p.full_name, 'Kabarak student')
        ),
        '[]'::json
      )
      FROM public.organization_memberships m
      LEFT JOIN public.profiles p ON p.id = m.user_id
      WHERE m.organization_id = v_org_id
        AND m.status = 'active'
    ),
    'club_badges', (
      SELECT coalesce(
        json_agg(
          json_build_object(
            'id', b.id,
            'name', b.name,
            'description', b.description,
            'color', b.color
          )
          ORDER BY b.name
        ),
        '[]'::json
      )
      FROM public.organization_badges b
      WHERE b.organization_id = v_org_id
        AND b.kind = 'club'
        AND b.is_active = true
    )
  )
  INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_organization_details(
  p_organization_id uuid,
  p_name text,
  p_category text,
  p_description text,
  p_logo_url text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_club_membership_approver(p_organization_id) THEN
    RAISE EXCEPTION 'Only a club administrator or platform administrator can edit club details'
      USING errcode = '42501';
  END IF;

  IF length(trim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 100
     OR length(trim(coalesce(p_category, ''))) NOT BETWEEN 2 AND 60
     OR length(trim(coalesce(p_description, ''))) NOT BETWEEN 10 AND 1000 THEN
    RAISE EXCEPTION 'Check the club name, category, and description lengths'
      USING errcode = '22023';
  END IF;

  IF p_logo_url IS NOT NULL
     AND p_logo_url !~ '^https://res\.cloudinary\.com/[A-Za-z0-9_-]+/image/upload/' THEN
    RAISE EXCEPTION 'The club logo URL is invalid' USING errcode = '22023';
  END IF;

  UPDATE public.organizations
    SET name = trim(p_name),
        category = trim(p_category),
        description = trim(p_description),
        logo_url = p_logo_url
    WHERE id = p_organization_id
      AND status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This club is unavailable for editing' USING errcode = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_club_member(
  p_organization_id uuid,
  p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_club_membership_approver(p_organization_id) THEN
    RAISE EXCEPTION 'You are not allowed to remove members from this club'
      USING errcode = '42501';
  END IF;

  UPDATE public.organization_memberships
    SET status = 'left'
    WHERE organization_id = p_organization_id
      AND user_id = p_user_id
      AND status = 'active'
      AND role = 'member';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active member not found' USING errcode = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_organization_join_request(
  p_organization_id uuid,
  p_user_id uuid,
  p_approved boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_club_membership_approver(p_organization_id) THEN
    RAISE EXCEPTION 'You are not allowed to review this join request'
      USING errcode = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_organization_id
      AND o.membership_fee > 0
  ) THEN
    RAISE EXCEPTION 'Paid memberships must be reviewed through the Treasurer and Administrator queues'
      USING errcode = '42501';
  END IF;

  UPDATE public.organization_memberships
    SET status = CASE WHEN p_approved THEN 'active' ELSE 'rejected' END,
        role = 'member',
        reviewed_by = (SELECT auth.uid()),
        reviewed_at = now()
    WHERE organization_id = p_organization_id
      AND user_id = p_user_id
      AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This join request is no longer pending' USING errcode = 'P0002';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.request_to_join_organization(p_organization_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_membership_fee numeric(12,2);
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in before requesting to join' USING errcode = '42501';
  END IF;

  SELECT o.membership_fee
    INTO v_membership_fee
    FROM public.organizations o
    WHERE o.id = p_organization_id
      AND o.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This organization is not accepting join requests'
      USING errcode = 'P0002';
  END IF;

  IF coalesce(v_membership_fee, 0) > 0 THEN
    RAISE EXCEPTION 'Submit a membership application so the Treasurer can verify payment'
      USING errcode = '42501';
  END IF;

  INSERT INTO public.organization_memberships AS existing_membership
    (organization_id, user_id, role, status)
  VALUES (p_organization_id, v_user_id, 'member', 'pending')
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET role = 'member',
        status = 'pending',
        requested_at = now(),
        reviewed_by = null,
        reviewed_at = null
    WHERE existing_membership.status IN ('rejected', 'left');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You already have an active membership or a pending request'
      USING errcode = '23505';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_organization_role(
  p_organization_id uuid,
  p_user_id uuid,
  p_role text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Only a platform administrator can assign club roles'
      USING errcode = '42501';
  END IF;

  IF p_role IS NULL OR p_role NOT IN (
    'member', 'administrator', 'treasurer', 'secretary', 'manager', 'owner',
    'club_admin', 'membership_manager', 'event_manager'
  ) THEN
    RAISE EXCEPTION 'Choose a valid club role' USING errcode = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = p_organization_id
      AND o.status = 'active'
  ) THEN
    RAISE EXCEPTION 'This club is not active' USING errcode = 'P0002';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'The selected account does not exist' USING errcode = 'P0002';
  END IF;

  INSERT INTO public.organization_memberships (
    organization_id, user_id, role, status, reviewed_by, reviewed_at,
    role_assigned_by, role_assigned_at
  )
  VALUES (
    p_organization_id, p_user_id, p_role, 'active', (SELECT auth.uid()), now(),
    (SELECT auth.uid()), now()
  )
  ON CONFLICT (organization_id, user_id) DO UPDATE
    SET role = excluded.role,
        status = 'active',
        reviewed_by = excluded.reviewed_by,
        reviewed_at = excluded.reviewed_at,
        role_assigned_by = excluded.role_assigned_by,
        role_assigned_at = excluded.role_assigned_at;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_club_membership_application(
  p_organization_id uuid,
  p_full_name text,
  p_email text,
  p_phone text,
  p_student_id text,
  p_course text,
  p_year_of_study text,
  p_notes text,
  p_mpesa_code text,
  p_amount_claimed numeric,
  p_payment_date date,
  p_payer_mpesa_name text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid := (SELECT auth.uid());
  v_membership_fee numeric(12,2);
  v_application_id uuid;
  v_mpesa_code text := upper(regexp_replace(coalesce(p_mpesa_code, ''), '[[:space:]]+', '', 'g'));
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sign in before submitting a membership application'
      USING errcode = '42501';
  END IF;

  IF length(trim(coalesce(p_full_name, ''))) NOT BETWEEN 2 AND 150
     OR length(trim(coalesce(p_email, ''))) NOT BETWEEN 3 AND 254
     OR trim(p_email) !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     OR length(coalesce(p_notes, '')) > 2000 THEN
    RAISE EXCEPTION 'Check the application name, email, and notes'
      USING errcode = '22023';
  END IF;

  SELECT o.membership_fee
    INTO v_membership_fee
    FROM public.organizations o
    WHERE o.id = p_organization_id
      AND o.status = 'active'
    FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This club is not accepting applications'
      USING errcode = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.organization_memberships m
    WHERE m.organization_id = p_organization_id
      AND m.user_id = v_user_id
      AND m.status = 'active'
  ) THEN
    RAISE EXCEPTION 'You are already an active member of this club'
      USING errcode = '23505';
  END IF;

  IF coalesce(v_membership_fee, 0) > 0
     AND (v_mpesa_code = '' OR p_amount_claimed IS NULL OR p_amount_claimed <= 0) THEN
    RAISE EXCEPTION 'Enter a valid M-Pesa code and positive amount paid'
      USING errcode = '22023';
  END IF;

  INSERT INTO public.club_membership_applications (
    organization_id, applicant_id, full_name, email, phone, student_id,
    course, year_of_study, notes, mpesa_code, amount_claimed, payment_date,
    payer_mpesa_name, membership_fee_snapshot, status
  )
  VALUES (
    p_organization_id,
    v_user_id,
    trim(p_full_name),
    trim(p_email),
    nullif(trim(coalesce(p_phone, '')), ''),
    nullif(trim(coalesce(p_student_id, '')), ''),
    nullif(trim(coalesce(p_course, '')), ''),
    nullif(trim(coalesce(p_year_of_study, '')), ''),
    coalesce(p_notes, ''),
    CASE WHEN coalesce(v_membership_fee, 0) > 0 THEN v_mpesa_code ELSE NULL END,
    CASE WHEN coalesce(v_membership_fee, 0) > 0 THEN p_amount_claimed ELSE NULL END,
    CASE WHEN coalesce(v_membership_fee, 0) > 0 THEN p_payment_date ELSE NULL END,
    CASE WHEN coalesce(v_membership_fee, 0) > 0
      THEN nullif(trim(coalesce(p_payer_mpesa_name, '')), '')
      ELSE NULL
    END,
    coalesce(v_membership_fee, 0),
    CASE WHEN coalesce(v_membership_fee, 0) > 0
      THEN 'pending_treasurer'
      ELSE 'pending_admin'
    END
  )
  RETURNING id INTO v_application_id;

  IF coalesce(v_membership_fee, 0) > 0 THEN
    INSERT INTO public.club_payment_records (
      organization_id, purpose, membership_application_id, payer_user_id,
      mpesa_code, payer_mpesa_name, amount_claimed, payment_date, status
    )
    VALUES (
      p_organization_id, 'membership', v_application_id, v_user_id,
      v_mpesa_code, nullif(trim(coalesce(p_payer_mpesa_name, '')), ''),
      p_amount_claimed, p_payment_date, 'pending_verification'
    );
  END IF;

  RETURN v_application_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_club_membership_payment(
  p_application_id uuid,
  p_decision text,
  p_amount_verified numeric,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_organization_id uuid;
  v_payment_id uuid;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('verified', 'rejected') THEN
    RAISE EXCEPTION 'Choose verify or reject' USING errcode = '22023';
  END IF;

  SELECT a.organization_id
    INTO v_organization_id
    FROM public.club_membership_applications a
    WHERE a.id = p_application_id
      AND a.status = 'pending_treasurer'
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This application is no longer awaiting payment review'
      USING errcode = 'P0002';
  END IF;

  IF NOT public.is_club_treasurer(v_organization_id) THEN
    RAISE EXCEPTION 'Only the club Treasurer can verify membership payments'
      USING errcode = '42501';
  END IF;

  SELECT r.id
    INTO v_payment_id
    FROM public.club_payment_records r
    WHERE r.organization_id = v_organization_id
      AND r.membership_application_id = p_application_id
      AND r.purpose = 'membership'
      AND r.status = 'pending_verification'
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No pending payment was found for this application'
      USING errcode = 'P0002';
  END IF;

  IF p_decision = 'verified'
     AND (p_amount_verified IS NULL OR p_amount_verified <= 0) THEN
    RAISE EXCEPTION 'Enter the amount confirmed from the M-Pesa statement'
      USING errcode = '22023';
  END IF;

  INSERT INTO public.club_payment_verifications (
    payment_id, verifier_id, decision, amount_verified, note, evidence_source
  )
  VALUES (
    v_payment_id, (SELECT auth.uid()), p_decision,
    CASE WHEN p_decision = 'verified' THEN p_amount_verified ELSE NULL END,
    left(coalesce(p_note, ''), 1000),
    'manual_mpesa_statement'
  );

  UPDATE public.club_payment_records
    SET status = p_decision,
        amount_verified = CASE
          WHEN p_decision = 'verified' THEN p_amount_verified
          ELSE NULL
        END,
        updated_at = now()
    WHERE id = v_payment_id;

  UPDATE public.club_membership_applications
    SET status = CASE
          WHEN p_decision = 'verified' THEN 'pending_admin'
          ELSE 'payment_rejected'
        END,
        treasurer_note = nullif(left(coalesce(p_note, ''), 1000), ''),
        reviewed_by_treasurer = (SELECT auth.uid()),
        treasurer_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_application_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_club_membership_admission(
  p_application_id uuid,
  p_decision text,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_application public.club_membership_applications%ROWTYPE;
BEGIN
  IF p_decision IS NULL OR p_decision NOT IN ('admit', 'reject') THEN
    RAISE EXCEPTION 'Choose admit or reject' USING errcode = '22023';
  END IF;

  SELECT a.*
    INTO v_application
    FROM public.club_membership_applications a
    WHERE a.id = p_application_id
      AND a.status = 'pending_admin'
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'This application is no longer awaiting admission review'
      USING errcode = 'P0002';
  END IF;

  IF NOT public.is_club_membership_approver(v_application.organization_id) THEN
    RAISE EXCEPTION 'Only a club administrator can decide membership admission'
      USING errcode = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.organizations o
    WHERE o.id = v_application.organization_id
      AND o.status = 'active'
  ) THEN
    RAISE EXCEPTION 'This club is no longer active' USING errcode = 'P0002';
  END IF;

  IF p_decision = 'admit' AND v_application.membership_fee_snapshot > 0
     AND coalesce((
       SELECT sum(r.amount_verified)
       FROM public.club_payment_records r
       WHERE r.organization_id = v_application.organization_id
         AND r.membership_application_id = p_application_id
         AND r.purpose = 'membership'
         AND r.status = 'verified'
     ), 0) < v_application.membership_fee_snapshot THEN
    RAISE EXCEPTION 'A verified payment covering the membership fee is required before admission'
      USING errcode = '42501';
  END IF;

  IF p_decision = 'admit' THEN
    INSERT INTO public.organization_memberships AS existing_membership (
      organization_id, user_id, role, status, requested_at, reviewed_by, reviewed_at
    )
    VALUES (
      v_application.organization_id,
      v_application.applicant_id,
      'member',
      'active',
      now(),
      (SELECT auth.uid()),
      now()
    )
    ON CONFLICT (organization_id, user_id) DO UPDATE
      SET role = CASE
            WHEN existing_membership.status = 'active'
              AND existing_membership.role <> 'member'
            THEN existing_membership.role
            ELSE 'member'
          END,
          status = 'active',
          reviewed_by = excluded.reviewed_by,
          reviewed_at = excluded.reviewed_at;
  END IF;

  UPDATE public.club_membership_applications
    SET status = CASE
          WHEN p_decision = 'admit' THEN 'admitted'
          ELSE 'admission_rejected'
        END,
        admin_note = nullif(left(coalesce(p_note, ''), 1000), ''),
        reviewed_by_admin = (SELECT auth.uid()),
        admin_reviewed_at = now(),
        updated_at = now()
    WHERE id = p_application_id;
END;
$$;

DROP POLICY IF EXISTS club_apps_insert ON public.club_membership_applications;
DROP POLICY IF EXISTS club_apps_update_officers ON public.club_membership_applications;
DROP POLICY IF EXISTS club_pay_insert ON public.club_payment_records;
DROP POLICY IF EXISTS club_pay_update_treasurer ON public.club_payment_records;
DROP POLICY IF EXISTS club_ver_insert ON public.club_payment_verifications;

REVOKE INSERT, UPDATE, DELETE ON public.club_membership_applications FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.club_payment_records FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.club_payment_verifications FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.submit_club_membership_application(
  uuid, text, text, text, text, text, text, text, text, numeric, date, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.review_club_membership_payment(uuid, text, numeric, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.review_club_membership_admission(uuid, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_club_officer(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_club_treasurer(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_club_membership_approver(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_organization_manager(uuid) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.submit_club_membership_application(
  uuid, text, text, text, text, text, text, text, text, numeric, date, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_club_membership_payment(uuid, text, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_club_membership_admission(uuid, text, text) TO authenticated;

GRANT EXECUTE ON FUNCTION public.is_club_officer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_club_treasurer(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_club_membership_approver(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_organization_manager(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_club_manage_data(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_organization_details(uuid, text, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remove_club_member(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_organization_join_request(uuid, uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_to_join_organization(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.assign_organization_role(uuid, uuid, text) TO authenticated;
