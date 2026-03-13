


SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE SCHEMA IF NOT EXISTS "public";


ALTER SCHEMA "public" OWNER TO "pg_database_owner";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE TYPE "public"."attendance_status_enum" AS ENUM (
    'on_time',
    'late',
    'absent',
    'half_day',
    'early_departure',
    'overtime'
);


ALTER TYPE "public"."attendance_status_enum" OWNER TO "postgres";


CREATE TYPE "public"."document_type_enum" AS ENUM (
    'aadhaar',
    'pan',
    'photo'
);


ALTER TYPE "public"."document_type_enum" OWNER TO "postgres";


CREATE TYPE "public"."punch_result_enum" AS ENUM (
    'success',
    'failed'
);


ALTER TYPE "public"."punch_result_enum" OWNER TO "postgres";


CREATE TYPE "public"."registration_type_enum" AS ENUM (
    'leader',
    'sabhasadh',
    'treasurer',
    'secretary',
    'founderChairman',
    'ceo',
    'cfo',
    'coo',
    'cmo',
    'cto',
    'chro',
    'boardOfDirectors',
    'managingDirector',
    'executiveDirector',
    'independentDirector',
    'nonExecutiveDirector',
    'companySecretary',
    'legalAdvisor',
    'vigilanceComplianceHead',
    'centralCoordinationHead',
    'itSecurityHead',
    'membershipFranchiseHead',
    'grievanceRedressalOfficer',
    'officeAdminKendra',
    'digitalReplyOperator',
    'telecallerKendra',
    'shiftSupervisorKendra',
    'officeBoyCentralOffice',
    'stateAdministrativeOfficer',
    'stateOperationsMonitoringOfficer',
    'stateProjectCoordinator',
    'stateTrainingOfficer',
    'officeAssistantState',
    'divisionalOperationsHead',
    'divisionalAuditOfficer',
    'detectiveInquiryOfficer',
    'officeAssistantDivisional',
    'zoneOperationsHead',
    'accountingCSRAssistant',
    'serviceTrackingCoordinator',
    'officeAssistantZone',
    'clusterAdministrativeOfficer',
    'financeOperationsController',
    'clusterLawyer',
    'clusterMarketingOfficer',
    'officeAssistantCluster',
    'miniClusterHead',
    'hrMiniCluster',
    'telecallerLadies',
    'accountantMiniCluster',
    'mediaRepresentative',
    'telecallerShift',
    'shiftSupervisorMiniCluster',
    'officeBoyMiniCluster',
    'groupLeaderAssistant'
);


ALTER TYPE "public"."registration_type_enum" OWNER TO "postgres";


CREATE TYPE "public"."verification_status_enum" AS ENUM (
    'pending',
    'approved',
    'rejected'
);


ALTER TYPE "public"."verification_status_enum" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."audit_user_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, old_data, new_data)
    VALUES (NEW.id, 'UPDATE', TG_TABLE_NAME, NEW.id, to_jsonb(OLD), to_jsonb(NEW));
  ELSIF TG_OP = 'INSERT' THEN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, new_data)
    VALUES (NEW.id, 'INSERT', TG_TABLE_NAME, NEW.id, to_jsonb(NEW));
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO audit_logs (user_id, action, table_name, record_id, old_data)
    VALUES (OLD.id, 'DELETE', TG_TABLE_NAME, OLD.id, to_jsonb(OLD));
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;


ALTER FUNCTION "public"."audit_user_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."calculate_hierarchy_level"("reg_type" "public"."registration_type_enum") RETURNS integer
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
BEGIN
    RETURN CASE reg_type
        WHEN 'founderChairman' THEN 7
        WHEN 'ceo' THEN 6
        WHEN 'cfo' THEN 6
        WHEN 'coo' THEN 6
        WHEN 'cmo' THEN 6
        WHEN 'cto' THEN 6
        WHEN 'chro' THEN 6
        WHEN 'boardOfDirectors' THEN 6
        WHEN 'managingDirector' THEN 6
        WHEN 'executiveDirector' THEN 6
        WHEN 'independentDirector' THEN 6
        WHEN 'nonExecutiveDirector' THEN 6
        WHEN 'companySecretary' THEN 6
        WHEN 'legalAdvisor' THEN 6
        WHEN 'vigilanceComplianceHead' THEN 6
        WHEN 'centralCoordinationHead' THEN 6
        WHEN 'itSecurityHead' THEN 6
        WHEN 'membershipFranchiseHead' THEN 6
        WHEN 'grievanceRedressalOfficer' THEN 6
        WHEN 'officeAdminKendra' THEN 6
        WHEN 'digitalReplyOperator' THEN 6
        WHEN 'telecallerKendra' THEN 6
        WHEN 'shiftSupervisorKendra' THEN 6
        WHEN 'officeBoyCentralOffice' THEN 6
        WHEN 'stateAdministrativeOfficer' THEN 5
        WHEN 'stateOperationsMonitoringOfficer' THEN 5
        WHEN 'stateProjectCoordinator' THEN 5
        WHEN 'stateTrainingOfficer' THEN 5
        WHEN 'officeAssistantState' THEN 5
        WHEN 'divisionalOperationsHead' THEN 4
        WHEN 'divisionalAuditOfficer' THEN 4
        WHEN 'detectiveInquiryOfficer' THEN 4
        WHEN 'officeAssistantDivisional' THEN 4
        WHEN 'zoneOperationsHead' THEN 3
        WHEN 'accountingCSRAssistant' THEN 3
        WHEN 'serviceTrackingCoordinator' THEN 3
        WHEN 'officeAssistantZone' THEN 3
        WHEN 'clusterAdministrativeOfficer' THEN 2
        WHEN 'financeOperationsController' THEN 2
        WHEN 'clusterLawyer' THEN 2
        WHEN 'clusterMarketingOfficer' THEN 2
        WHEN 'officeAssistantCluster' THEN 2
        WHEN 'miniClusterHead' THEN 1
        WHEN 'hrMiniCluster' THEN 1
        WHEN 'telecallerLadies' THEN 1
        WHEN 'accountantMiniCluster' THEN 1
        WHEN 'mediaRepresentative' THEN 1
        WHEN 'telecallerShift' THEN 1
        WHEN 'shiftSupervisorMiniCluster' THEN 1
        WHEN 'officeBoyMiniCluster' THEN 1
        WHEN 'leader' THEN 0
        WHEN 'sabhasadh' THEN 0
        WHEN 'secretary' THEN 0
        WHEN 'treasurer' THEN 0
        ELSE 0
    END;
END;
$$;


ALTER FUNCTION "public"."calculate_hierarchy_level"("reg_type" "public"."registration_type_enum") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_access_meeting"("p_meeting_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    AS $$DECLARE
  v_user_id uuid;
  v_user_vibhag_id uuid;
  v_meeting_creator_id uuid;
  v_meeting_vibhag_id uuid;
BEGIN
  -- Get current user info
  SELECT id, vibhag_id INTO v_user_id, v_user_vibhag_id
  FROM public.users
  WHERE auth_uid = auth.uid()::text;
  
  IF v_user_id IS NULL THEN
    RETURN false;
  END IF;
  
  -- Get meeting info
  SELECT created_by, vibhag_id INTO v_meeting_creator_id, v_meeting_vibhag_id
  FROM public.meetings
  WHERE id = p_meeting_id;
  
  -- User can access if they created it or belong to same vibhag
  RETURN (v_user_id = v_meeting_creator_id OR v_user_vibhag_id = v_meeting_vibhag_id);
END;$$;


ALTER FUNCTION "public"."can_access_meeting"("p_meeting_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_access_user"("target_user_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$DECLARE
    current_user_level INTEGER;
    target_user_level INTEGER;
    current_user_id UUID;
BEGIN
    SELECT id, hierarchy_level INTO current_user_id, current_user_level
    FROM users WHERE auth_uid = auth.uid()::text;
    
    IF current_user_id IS NULL THEN
        RETURN FALSE;
    END IF;
    
    SELECT hierarchy_level INTO target_user_level
    FROM users WHERE id = target_user_id;
    
    RETURN (
        target_user_id = current_user_id
        OR target_user_level < current_user_level
        OR current_user_level = 7
        OR EXISTS (
            SELECT 1 FROM users 
            WHERE id = target_user_id 
            AND (superior_id = current_user_id OR leader_id = current_user_id)
        )
    );
END;$$;


ALTER FUNCTION "public"."can_access_user"("target_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_meeting_has_minutes"("p_meeting_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$DECLARE
  v_count integer;
  v_user_vibhag_id uuid;
  v_meeting_vibhag_id uuid;
BEGIN
  -- Get current user's vibhag_id
  SELECT vibhag_id INTO v_user_vibhag_id
  FROM users
  WHERE auth_uid = auth.uid()::text;

  -- Get meeting's vibhag_id
  SELECT vibhag_id INTO v_meeting_vibhag_id
  FROM meetings
  WHERE id = p_meeting_id;

  -- Check if user can access this meeting
  IF v_user_vibhag_id IS NULL OR v_user_vibhag_id != v_meeting_vibhag_id THEN
    RETURN false;
  END IF;

  -- Check if minutes exist
  SELECT COUNT(*)
  INTO v_count
  FROM meeting_minutes
  WHERE meeting_id = p_meeting_id;
  
  RETURN v_count > 0;
END;$$;


ALTER FUNCTION "public"."check_meeting_has_minutes"("p_meeting_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_stub_org_unit"("p_stub_id" "uuid", "p_real_name" character varying, "p_head_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_old_name VARCHAR;
BEGIN
  -- Save old stub name for audit
  SELECT unit_name INTO v_old_name
  FROM public.organizational_units
  WHERE id = p_stub_id AND is_stub = TRUE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Org unit % is not a stub or does not exist', p_stub_id;
  END IF;

  -- Rename stub to real name and mark as active
  UPDATE public.organizational_units
  SET
    unit_name        = p_real_name,
    is_stub          = FALSE,
    original_stub_name = v_old_name,
    stub_resolved_at = NOW(),
    head_user_id     = p_head_user_id,
    link_status      = 'active',
    verification_status = 'pending',
    updated_at       = NOW()
  WHERE id = p_stub_id;

END;
$$;


ALTER FUNCTION "public"."claim_stub_org_unit"("p_stub_id" "uuid", "p_real_name" character varying, "p_head_user_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."claim_stub_org_unit"("p_stub_id" "uuid", "p_real_name" character varying, "p_head_user_id" "uuid") IS 'Called when a real head registers and takes over a stub placeholder unit. Renames it, marks it active, and assigns the head user.';



CREATE OR REPLACE FUNCTION "public"."clean_expired_refresh_tokens"() RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  UPDATE refresh_tokens 
  SET revoked = TRUE, revoked_at = NOW()
  WHERE expires_at < NOW() AND revoked = FALSE;
END;
$$;


ALTER FUNCTION "public"."clean_expired_refresh_tokens"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."clean_expired_sessions"() RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  DELETE FROM user_sessions WHERE expires_at < NOW();
END;
$$;


ALTER FUNCTION "public"."clean_expired_sessions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cleanup_expired_qr_codes"() RETURNS "void"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  DELETE FROM meeting_qr_codes
  WHERE expires_at < NOW() - INTERVAL '24 hours';
  
  RAISE NOTICE 'Cleaned up expired QR codes';
END;
$$;


ALTER FUNCTION "public"."cleanup_expired_qr_codes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_meeting"("meeting_data" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_meeting_id uuid;
  v_result jsonb;
BEGIN
  -- Insert meeting
  INSERT INTO meetings (
    meeting_id,
    title,
    meeting_type,
    scheduled_date,
    start_time,
    end_time,
    location,
    meeting_link,
    agenda,
    expected_attendees,
    created_by,
    vibhag_id,
    organizational_unit_id,
    visible_to_hierarchy_level,
    status,
    send_to_others
  )
  VALUES (
    (meeting_data->>'meeting_id')::text,
    (meeting_data->>'title')::text,
    (meeting_data->>'meeting_type')::text,
    (meeting_data->>'scheduled_date')::date,
    (meeting_data->>'start_time')::time,
    (meeting_data->>'end_time')::time,
    (meeting_data->>'location')::text,
    (meeting_data->>'meeting_link')::text,
    (meeting_data->>'agenda')::text,
    (meeting_data->>'expected_attendees')::integer,
    (meeting_data->>'created_by')::uuid,
    (meeting_data->>'vibhag_id')::uuid,
    (meeting_data->>'organizational_unit_id')::uuid,
    (meeting_data->>'visible_to_hierarchy_level')::integer,
    (meeting_data->>'status')::text,
    COALESCE((meeting_data->>'send_to_others')::boolean, true)
  )
  RETURNING id INTO v_meeting_id;

  -- Get the created meeting
  SELECT to_jsonb(m.*) INTO v_result
  FROM meetings m
  WHERE m.id = v_meeting_id;

  RETURN v_result;
END;
$$;


ALTER FUNCTION "public"."create_meeting"("meeting_data" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_stub_chain_if_needed"("p_target_level" integer, "p_known_names" "jsonb", "p_created_by" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_level_types TEXT[] := ARRAY['vibhag','mini_cluster','cluster','zone','division','state','kendra'];
  -- index 0=vibhag,1=mini_cluster,2=cluster,3=zone,4=division,5=state
  v_type TEXT;
  v_name TEXT;
  v_parent_id UUID := NULL;
  v_current_id UUID := NULL;
  v_stub_counter INT;
  v_unit_code TEXT;
  i INT;
BEGIN
  -- Build from TOP (state=5) DOWN to target level
  -- First pass: find or create from level 5 down to p_target_level
  FOR i IN REVERSE 5..p_target_level LOOP
    v_type := v_level_types[i + 1];  -- +1 because array is 1-indexed
    v_name := p_known_names ->> v_type;

    IF v_name IS NOT NULL THEN
      -- Real name provided — try to find existing active unit
      SELECT id INTO v_current_id
      FROM public.organizational_units
      WHERE unit_type = v_type
        AND unit_name ILIKE v_name
        AND is_stub = FALSE
        AND deleted_at IS NULL
        AND (v_parent_id IS NULL OR parent_id = v_parent_id)
      LIMIT 1;

      IF v_current_id IS NULL THEN
        -- Real name given but unit doesn't exist — create it as active
        v_unit_code := upper(v_type) || '-' || substring(md5(random()::text) from 1 for 6);
        INSERT INTO public.organizational_units (
          unit_code, unit_name, unit_type, parent_id,
          is_stub, stub_created_by, link_status, is_active, created_at, updated_at
        ) VALUES (
          v_unit_code, v_name, v_type, v_parent_id,
          FALSE, p_created_by, 'active', TRUE, NOW(), NOW()
        ) RETURNING id INTO v_current_id;
      END IF;

    ELSE
      -- Name unknown — create a stub
      SELECT COUNT(*) + 1 INTO v_stub_counter
      FROM public.organizational_units
      WHERE is_stub = TRUE AND unit_type = v_type;

      v_name := 'TBD-' || upper(v_type) || '-' || v_stub_counter;
      v_unit_code := 'STUB-' || upper(v_type) || '-' || substring(md5(random()::text) from 1 for 6);

      INSERT INTO public.organizational_units (
        unit_code, unit_name, unit_type, parent_id,
        is_stub, stub_created_by, link_status, is_active, created_at, updated_at
      ) VALUES (
        v_unit_code, v_name, v_type, v_parent_id,
        TRUE, p_created_by, 'stub', TRUE, NOW(), NOW()
      ) RETURNING id INTO v_current_id;
    END IF;

    v_parent_id := v_current_id;
  END LOOP;

  -- v_current_id is now the org unit ID for p_target_level
  RETURN v_current_id;
END;
$$;


ALTER FUNCTION "public"."create_stub_chain_if_needed"("p_target_level" integer, "p_known_names" "jsonb", "p_created_by" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."create_stub_chain_if_needed"("p_target_level" integer, "p_known_names" "jsonb", "p_created_by" "uuid") IS 'Creates a complete parent chain of org units from state down to target level. Unknown levels become stubs (TBD-ZONE-1 etc). Returns the org unit ID for the target level to link the invited user to.';



CREATE OR REPLACE FUNCTION "public"."debug_user_meeting_access"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$DECLARE
  v_result jsonb;
  v_user_id uuid;
  v_vibhag_id uuid;
  v_auth_uid text;
  v_meeting_count integer;
  v_total_meetings integer;
BEGIN
  -- Get Firebase UID
  v_auth_uid := auth.uid()::text;
  
  -- Get user info
  SELECT id, vibhag_id INTO v_user_id, v_vibhag_id
  FROM users
  WHERE auth_uid = v_auth_uid;
  
  -- Count meetings in user's vibhag
  SELECT COUNT(*) INTO v_meeting_count
  FROM meetings
  WHERE vibhag_id = v_vibhag_id;
  
  -- Count total meetings
  SELECT COUNT(*) INTO v_total_meetings
  FROM meetings;
  
  v_result := jsonb_build_object(
    'auth_uid', v_auth_uid,
    'user_id', v_user_id,
    'user_vibhag_id', v_vibhag_id,
    'meetings_in_user_vibhag', v_meeting_count,
    'total_meetings_in_db', v_total_meetings,
    'has_user', (v_user_id IS NOT NULL),
    'has_vibhag', (v_vibhag_id IS NOT NULL)
  );
  
  RETURN v_result;
END;$$;


ALTER FUNCTION "public"."debug_user_meeting_access"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fetch_meetings_for_user"("p_firebase_uid" "text") RETURNS TABLE("id" "uuid", "meeting_id" character varying, "title" character varying, "meeting_type" character varying, "scheduled_date" "date", "start_time" time without time zone, "end_time" time without time zone, "location" character varying, "meeting_link" character varying, "agenda" "text", "expected_attendees" integer, "status" character varying, "created_by" "uuid", "vibhag_id" "uuid", "organizational_unit_id" "uuid", "visible_to_hierarchy_level" integer, "send_to_others" boolean, "notes" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone, "created_by_user" "jsonb", "vibhag" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user_vibhag_id uuid;
BEGIN
  RAISE NOTICE 'fetch_meetings_for_user called with auth_uid: %', p_firebase_uid;
  
  -- Get current user's vibhag_id using passed auth_uid (aliased parameter from old firebase_uid)
  SELECT u.vibhag_id INTO v_user_vibhag_id
  FROM users u
  WHERE u.auth_uid = p_firebase_uid;
  
  IF v_user_vibhag_id IS NULL THEN
    RAISE NOTICE 'No vibhag found for auth_uid: %', p_firebase_uid;
    RETURN;
  END IF;
  
  -- Return meetings from user's vibhag
  RETURN QUERY
  SELECT 
    m.id, m.meeting_id, m.title, m.meeting_type, m.scheduled_date, m.start_time, m.end_time,
    m.location, m.meeting_link, m.agenda, m.expected_attendees, m.status, m.created_by,
    m.vibhag_id, m.organizational_unit_id, m.visible_to_hierarchy_level, m.send_to_others,
    m.notes, m.created_at, m.updated_at,
    jsonb_build_object('id', u.id, 'full_name', u.full_name, 'photo_url', u.photo_url) AS created_by_user,
    jsonb_build_object('id', v.id, 'vibhag_name', v.vibhag_name) AS vibhag
  FROM meetings m
  LEFT JOIN users u ON m.created_by = u.id
  LEFT JOIN vibhags v ON m.vibhag_id = v.id
  WHERE m.vibhag_id = v_user_vibhag_id
  ORDER BY m.scheduled_date DESC;
END;
$$;


ALTER FUNCTION "public"."fetch_meetings_for_user"("p_firebase_uid" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_enquiry_number"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    day_month text;
    suffix text;
BEGIN
    -- Get DDMM (e.g., 2602 for 26th Feb)
    day_month := to_char(now(), 'DDMM');
    
    -- Generate 4 distinct random chars (hex)
    suffix :=  upper(substring(md5(random()::text), 1, 4));
  
    -- Format: 2602-4FCB
    NEW.enquiry_number := day_month || '-' || suffix;
  
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."generate_enquiry_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_grievance_number"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  year_code varchar(2);
  month_code varchar(2);
  sequence_num varchar(6);
  counter integer;
BEGIN
  year_code := TO_CHAR(NOW(), 'YY');
  month_code := TO_CHAR(NOW(), 'MM');
  
  SELECT COUNT(*) + 1 INTO counter
  FROM public.grievances
  WHERE TO_CHAR(created_at, 'YYMM') = year_code || month_code;
  
  -- Format: GRV-YYMM-000001
  sequence_num := LPAD(counter::text, 6, '0');
  NEW.grievance_number := 'GRV-' || year_code || month_code || '-' || sequence_num;
  
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."generate_grievance_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."generate_meeting_qr"("p_meeting_id" "uuid", "p_firebase_uid" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user_id uuid;
  v_qr_token varchar(64);
  v_qr_id uuid;
BEGIN
  -- Get user ID
  SELECT id INTO v_user_id
  FROM users
  WHERE auth_uid = p_firebase_uid;
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  
  -- Check if user is the meeting creator or in same vibhag
  IF NOT EXISTS (
    SELECT 1 FROM meetings m
    INNER JOIN users u ON u.id = v_user_id
    WHERE m.id = p_meeting_id
    AND (m.created_by = v_user_id OR m.vibhag_id = u.vibhag_id)
  ) THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  
  -- Deactivate any existing active QR codes for this meeting
  UPDATE meeting_qr_codes
  SET is_active = false
  WHERE meeting_id = p_meeting_id AND is_active = true;
  
  -- Generate random 16-character token
  v_qr_token := upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 16));
  
  -- Insert new QR code (without expires_at)
  INSERT INTO meeting_qr_codes (
    meeting_id, qr_token, generated_by, is_active
  ) VALUES (
    p_meeting_id, v_qr_token, v_user_id, true
  ) RETURNING id INTO v_qr_id;
  
  -- Return QR data
  RETURN jsonb_build_object(
    'qr_id', v_qr_id,
    'qr_token', v_qr_token,
    'meeting_id', p_meeting_id,
    'qr_data', 'shivshakti://attendance?m=' || p_meeting_id || '&t=' || v_qr_token
  );
END;
$$;


ALTER FUNCTION "public"."generate_meeting_qr"("p_meeting_id" "uuid", "p_firebase_uid" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_all_meeting_minutes_for_vibhag"() RETURNS TABLE("meeting_data" "jsonb", "minutes_data" "jsonb")
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user_vibhag_id uuid;
BEGIN
  -- Get current user's vibhag_id
  SELECT vibhag_id INTO v_user_vibhag_id
  FROM users
  WHERE auth_uid = auth.uid()::text;
  
  IF v_user_vibhag_id IS NULL THEN
    RETURN;
  END IF;
  
  -- Return only meetings from user's vibhag
  RETURN QUERY
  SELECT 
    to_jsonb(m.*) AS meeting_data,
    to_jsonb(mm.*) AS minutes_data
  FROM meeting_minutes mm
  INNER JOIN meetings m ON mm.meeting_id = m.id
  WHERE m.vibhag_id = v_user_vibhag_id
  ORDER BY m.scheduled_date DESC, mm.created_at DESC;
END;
$$;


ALTER FUNCTION "public"."get_all_meeting_minutes_for_vibhag"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_current_user_info"() RETURNS TABLE("user_id" "uuid", "firebase_uid" "text", "registration_type" "text", "vibhag_id" "uuid", "superior_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$SELECT 
    id,
    auth_uid,
    registration_type,
    vibhag_id,
    superior_id
  FROM users
  WHERE auth_uid = auth.uid()::text
  AND deleted_at IS NULL
  LIMIT 1;$$;


ALTER FUNCTION "public"."get_current_user_info"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_descendant_org_units"("parent_unit_id" "uuid") RETURNS TABLE("id" "uuid", "unit_code" character varying, "unit_name" character varying, "unit_type" character varying, "hierarchy_level" integer, "hierarchy_path" "text")
    LANGUAGE "plpgsql" STABLE
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        ou.id,
        ou.unit_code,
        ou.unit_name,
        ou.unit_type,
        ou.hierarchy_level,
        ou.hierarchy_path
    FROM public.organizational_units ou
    WHERE ou.hierarchy_path LIKE (
        SELECT hierarchy_path || '%'
        FROM public.organizational_units
        WHERE id = parent_unit_id
    )
    AND ou.id != parent_unit_id
    AND ou.deleted_at IS NULL
    ORDER BY ou.hierarchy_level DESC, ou.unit_name;
END;
$$;


ALTER FUNCTION "public"."get_descendant_org_units"("parent_unit_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_descendant_org_units"("parent_unit_id" "uuid") IS 'Get all organizational units below a given parent unit';



CREATE OR REPLACE FUNCTION "public"."get_meeting_attendance_list"("p_meeting_id" "uuid", "p_firebase_uid" "text") RETURNS TABLE("user_id" "uuid", "full_name" "text", "phone" "text", "status" character varying, "check_in_time" timestamp with time zone, "is_present" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user_id uuid;
  v_meeting_vibhag_id uuid;
BEGIN
  -- Get user info
  SELECT id INTO v_user_id
  FROM users
  WHERE auth_uid = p_firebase_uid;
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  
  -- Get meeting vibhag
  SELECT vibhag_id INTO v_meeting_vibhag_id
  FROM meetings
  WHERE id = p_meeting_id;
  
  -- Return all users in vibhag with their attendance status
  RETURN QUERY
  SELECT 
    u.id AS user_id,
    u.full_name::text,
    u.phone::text,
    COALESCE(ma.status, 'absent')::varchar AS status,
    ma.check_in_time,
    (ma.id IS NOT NULL) AS is_present
  FROM users u
  LEFT JOIN meeting_attendance ma ON ma.user_id = u.id AND ma.meeting_id = p_meeting_id
  WHERE u.vibhag_id = v_meeting_vibhag_id
  AND u.is_active = true
  ORDER BY ma.check_in_time ASC NULLS LAST, u.full_name ASC;
END;
$$;


ALTER FUNCTION "public"."get_meeting_attendance_list"("p_meeting_id" "uuid", "p_firebase_uid" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_meeting_minutes_by_meeting_id"("p_meeting_id" "uuid") RETURNS TABLE("id" "uuid", "meeting_id" "uuid", "actual_attendees" integer, "duration" "text", "discussion_points" "jsonb", "decisions" "jsonb", "created_by" "uuid", "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user_vibhag_id uuid;
  v_meeting_vibhag_id uuid;
BEGIN
  -- Get current user's vibhag_id
  SELECT vibhag_id INTO v_user_vibhag_id
  FROM users
  WHERE auth_uid = auth.uid()::text;

  -- Get meeting's vibhag_id
  SELECT vibhag_id INTO v_meeting_vibhag_id
  FROM meetings m
  WHERE m.id = p_meeting_id;

  -- Check if user can access this meeting
  IF v_user_vibhag_id IS NULL OR v_user_vibhag_id != v_meeting_vibhag_id THEN
    RETURN;
  END IF;

  -- Return meeting minutes
  RETURN QUERY
  SELECT 
    mm.id, mm.meeting_id, mm.actual_attendees, mm.duration::text,
    mm.discussion_points, mm.decisions, mm.created_by, mm.created_at, mm.updated_at
  FROM meeting_minutes mm
  WHERE mm.meeting_id = p_meeting_id;
END;
$$;


ALTER FUNCTION "public"."get_meeting_minutes_by_meeting_id"("p_meeting_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_meeting_minutes_with_creator"("p_meeting_id" "uuid") RETURNS TABLE("id" "uuid", "meeting_id" "uuid", "actual_attendees" integer, "duration" character varying, "discussion_points" "jsonb", "decisions" "jsonb", "created_by" "uuid", "creator_name" "text", "creator_role" "text", "created_at" timestamp with time zone, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
BEGIN
  RETURN QUERY
  SELECT 
    mm.id,
    mm.meeting_id,
    mm.actual_attendees,
    mm.duration,
    mm.discussion_points,
    mm.decisions,
    mm.created_by,
    u.full_name as creator_name,
    u.registration_type::text as creator_role,
    mm.created_at,
    mm.updated_at
  FROM public.meeting_minutes mm
  LEFT JOIN public.users u ON u.id = mm.created_by
  WHERE mm.meeting_id = p_meeting_id;
END;
$$;


ALTER FUNCTION "public"."get_meeting_minutes_with_creator"("p_meeting_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_org_unit_by_path"("p_state" character varying DEFAULT NULL::character varying, "p_division" character varying DEFAULT NULL::character varying, "p_zone" character varying DEFAULT NULL::character varying, "p_cluster" character varying DEFAULT NULL::character varying, "p_mini_cluster" character varying DEFAULT NULL::character varying) RETURNS TABLE("id" "uuid", "unit_code" character varying, "unit_name" character varying, "unit_type" character varying, "hierarchy_level" integer)
    LANGUAGE "plpgsql" STABLE
    AS $$
BEGIN
    -- Determine which level to fetch based on provided parameters
    IF p_mini_cluster IS NOT NULL THEN
        RETURN QUERY
        SELECT ou.id, ou.unit_code, ou.unit_name, ou.unit_type, ou.hierarchy_level
        FROM public.organizational_units ou
        WHERE ou.unit_type = 'mini_cluster'
          AND ou.mini_cluster_name = p_mini_cluster
          AND ou.cluster_name = p_cluster
          AND ou.zone_name = p_zone
          AND ou.division_name = p_division
          AND ou.state_name = p_state
          AND ou.deleted_at IS NULL
        LIMIT 1;
    ELSIF p_cluster IS NOT NULL THEN
        RETURN QUERY
        SELECT ou.id, ou.unit_code, ou.unit_name, ou.unit_type, ou.hierarchy_level
        FROM public.organizational_units ou
        WHERE ou.unit_type = 'cluster'
          AND ou.cluster_name = p_cluster
          AND ou.zone_name = p_zone
          AND ou.division_name = p_division
          AND ou.state_name = p_state
          AND ou.deleted_at IS NULL
        LIMIT 1;
    ELSIF p_zone IS NOT NULL THEN
        RETURN QUERY
        SELECT ou.id, ou.unit_code, ou.unit_name, ou.unit_type, ou.hierarchy_level
        FROM public.organizational_units ou
        WHERE ou.unit_type = 'zone'
          AND ou.zone_name = p_zone
          AND ou.division_name = p_division
          AND ou.state_name = p_state
          AND ou.deleted_at IS NULL
        LIMIT 1;
    ELSIF p_division IS NOT NULL THEN
        RETURN QUERY
        SELECT ou.id, ou.unit_code, ou.unit_name, ou.unit_type, ou.hierarchy_level
        FROM public.organizational_units ou
        WHERE ou.unit_type = 'division'
          AND ou.division_name = p_division
          AND ou.state_name = p_state
          AND ou.deleted_at IS NULL
        LIMIT 1;
    ELSIF p_state IS NOT NULL THEN
        RETURN QUERY
        SELECT ou.id, ou.unit_code, ou.unit_name, ou.unit_type, ou.hierarchy_level
        FROM public.organizational_units ou
        WHERE ou.unit_type = 'state'
          AND ou.state_name = p_state
          AND ou.deleted_at IS NULL
        LIMIT 1;
    END IF;
END;
$$;


ALTER FUNCTION "public"."get_org_unit_by_path"("p_state" character varying, "p_division" character varying, "p_zone" character varying, "p_cluster" character varying, "p_mini_cluster" character varying) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_attendance_history"("p_firebase_uid" "text", "p_limit" integer DEFAULT 10) RETURNS TABLE("meeting_id" "uuid", "meeting_title" character varying, "scheduled_date" "date", "check_in_time" timestamp with time zone, "status" character varying)
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user_id uuid;
BEGIN
  -- Get user ID
  SELECT id INTO v_user_id
  FROM users
  WHERE auth_uid = p_firebase_uid;
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  
  -- Return attendance history
  RETURN QUERY
  SELECT 
    m.id AS meeting_id,
    m.title,
    m.scheduled_date,
    ma.check_in_time,
    ma.status
  FROM meeting_attendance ma
  INNER JOIN meetings m ON m.id = ma.meeting_id
  WHERE ma.user_id = v_user_id
  ORDER BY m.scheduled_date DESC, ma.check_in_time DESC
  LIMIT p_limit;
END;
$$;


ALTER FUNCTION "public"."get_user_attendance_history"("p_firebase_uid" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_by_firebase_uid"("firebase_uid_param" "text") RETURNS TABLE("id" "uuid", "firebase_uid" "text", "full_name" "text", "hierarchy_level" integer, "vibhag_id" "uuid", "phone" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.id,
    u.auth_uid AS firebase_uid,
    u.full_name,
    u.hierarchy_level,
    u.vibhag_id,
    u.phone
  FROM users u
  WHERE u.auth_uid = firebase_uid_param
  LIMIT 1;
END;
$$;


ALTER FUNCTION "public"."get_user_by_firebase_uid"("firebase_uid_param" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_by_phone"("phone_param" "text") RETURNS TABLE("id" "uuid", "firebase_uid" "text", "full_name" "text", "hierarchy_level" integer, "vibhag_id" "uuid", "phone" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.id,
    u.firebase_uid,
    u.full_name,
    u.hierarchy_level,
    u.vibhag_id,
    u.phone
  FROM users u
  WHERE u.phone = phone_param
  LIMIT 1;
END;
$$;


ALTER FUNCTION "public"."get_user_by_phone"("phone_param" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_hierarchy_level"("firebase_uid_param" "text") RETURNS integer
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT hierarchy_level FROM public.users WHERE auth_uid = firebase_uid_param LIMIT 1;
$$;


ALTER FUNCTION "public"."get_user_hierarchy_level"("firebase_uid_param" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_registration_type"("firebase_uid_param" "text") RETURNS "public"."registration_type_enum"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT registration_type FROM public.users WHERE auth_uid = firebase_uid_param LIMIT 1;
$$;


ALTER FUNCTION "public"."get_user_registration_type"("firebase_uid_param" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_user_vibhag_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    AS $$
  SELECT vibhag_id 
  FROM public.users 
  WHERE auth_uid = auth.uid()::text
  LIMIT 1;
$$;


ALTER FUNCTION "public"."get_user_vibhag_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_users_in_org_hierarchy"("parent_unit_id" "uuid") RETURNS TABLE("id" "uuid", "full_name" character varying, "registration_type" "public"."registration_type_enum", "hierarchy_level" integer, "organizational_unit_id" "uuid", "unit_name" character varying)
    LANGUAGE "plpgsql" STABLE
    AS $$
BEGIN
    RETURN QUERY
    SELECT 
        u.id,
        u.full_name,
        u.registration_type,
        u.hierarchy_level,
        u.organizational_unit_id,
        ou.unit_name
    FROM public.users u
    JOIN public.organizational_units ou ON u.organizational_unit_id = ou.id
    WHERE ou.hierarchy_path LIKE (
        SELECT hierarchy_path || '%'
        FROM public.organizational_units
        WHERE id = parent_unit_id
    )
    AND u.deleted_at IS NULL
    AND u.is_active = true
    ORDER BY u.hierarchy_level DESC, u.full_name;
END;
$$;


ALTER FUNCTION "public"."get_users_in_org_hierarchy"("parent_unit_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."get_users_in_org_hierarchy"("parent_unit_id" "uuid") IS 'Get all users under an organizational unit including all descendant units';



CREATE OR REPLACE FUNCTION "public"."has_meeting_minutes"("p_meeting_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  minutes_count INTEGER;
BEGIN
  SELECT COUNT(*) INTO minutes_count
  FROM public.meeting_minutes
  WHERE meeting_id = p_meeting_id;
  
  RETURN minutes_count > 0;
END;
$$;


ALTER FUNCTION "public"."has_meeting_minutes"("p_meeting_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."insert_meeting_minutes"("p_meeting_id" "uuid", "p_actual_attendees" integer, "p_duration" "text", "p_discussion_points" "jsonb", "p_decisions" "jsonb", "p_created_by" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_minutes_id uuid;
BEGIN
  -- Insert meeting minutes
  INSERT INTO meeting_minutes (
    meeting_id,
    actual_attendees,
    duration,
    discussion_points,
    decisions,
    created_by
  )
  VALUES (
    p_meeting_id,
    p_actual_attendees,
    p_duration,
    p_discussion_points,
    p_decisions,
    p_created_by
  )
  RETURNING id INTO v_minutes_id;

  RETURN v_minutes_id;
END;
$$;


ALTER FUNCTION "public"."insert_meeting_minutes"("p_meeting_id" "uuid", "p_actual_attendees" integer, "p_duration" "text", "p_discussion_points" "jsonb", "p_decisions" "jsonb", "p_created_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_user_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
    current_user_id UUID;
BEGIN
    SELECT id INTO current_user_id 
    FROM users 
    WHERE auth_uid = auth.uid()::text;
    
    INSERT INTO audit_logs (
        user_id, action, table_name, record_id, old_data, new_data
    ) VALUES (
        current_user_id,
        TG_OP,
        'users',
        COALESCE(NEW.id, OLD.id),
        CASE WHEN TG_OP = 'DELETE' THEN row_to_json(OLD) ELSE NULL END,
        CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN row_to_json(NEW) ELSE NULL END
    );
    
    RETURN COALESCE(NEW, OLD);
END;
$$;


ALTER FUNCTION "public"."log_user_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_attendance_qr"("p_meeting_id" "uuid", "p_qr_token" character varying, "p_firebase_uid" "text", "p_device_info" "jsonb" DEFAULT NULL::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    AS $$
DECLARE
  v_user_id uuid;
  v_user_vibhag_id uuid;
  v_meeting_vibhag_id uuid;
  v_qr_record RECORD;
  v_meeting_record RECORD;
  v_attendance_id uuid;
  v_check_in_time timestamptz;
  v_status varchar;
  v_grace_period_minutes integer := 15;
  v_meeting_start_timestamp timestamptz;
BEGIN
  -- Get user info
  SELECT id, vibhag_id INTO v_user_id, v_user_vibhag_id
  FROM users
  WHERE auth_uid = p_firebase_uid;
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  
  -- Get meeting info
  SELECT * INTO v_meeting_record
  FROM meetings
  WHERE id = p_meeting_id;
  
  IF v_meeting_record IS NULL THEN
    INSERT INTO attendance_logs (meeting_id, user_id, qr_token, action, result, error_message, device_info)
    VALUES (p_meeting_id, v_user_id, p_qr_token, 'scan_attempt', 'failed', 'Meeting not found', p_device_info);
    RAISE EXCEPTION 'Meeting not found';
  END IF;
  
  -- Check if meeting status allows check-ins
  IF v_meeting_record.status IN ('completed', 'cancelled') THEN
    INSERT INTO attendance_logs (meeting_id, user_id, qr_token, action, result, error_message, device_info)
    VALUES (p_meeting_id, v_user_id, p_qr_token, 'scan_attempt', 'failed', 'Meeting is completed or cancelled', p_device_info);
    RAISE EXCEPTION 'Meeting is already completed or cancelled';
  END IF;

  -- Combine date and time to get full timestamp
  v_meeting_start_timestamp := (v_meeting_record.scheduled_date::text || ' ' || v_meeting_record.start_time::text)::timestamp AT TIME ZONE 'Asia/Kolkata';

  -- Check if current time is at least 15 minutes before meeting start time
  IF now() < v_meeting_start_timestamp - INTERVAL '15 minutes' THEN
    INSERT INTO attendance_logs (meeting_id, user_id, qr_token, action, result, error_message, device_info)
    VALUES (p_meeting_id, v_user_id, p_qr_token, 'scan_attempt', 'failed', 'Too early to scan', p_device_info);
    RAISE EXCEPTION 'You can only scan the QR code 15 minutes before the meeting starts.';
  END IF;
  
  -- Check if user belongs to meeting vibhag
  IF v_user_vibhag_id != v_meeting_record.vibhag_id THEN
    INSERT INTO attendance_logs (meeting_id, user_id, qr_token, action, result, error_message, device_info)
    VALUES (p_meeting_id, v_user_id, p_qr_token, 'scan_attempt', 'failed', 'User not in meeting vibhag', p_device_info);
    RAISE EXCEPTION 'You are not a member of this meeting vibhag';
  END IF;
  
  -- Verify QR code
  SELECT * INTO v_qr_record
  FROM meeting_qr_codes
  WHERE qr_token = p_qr_token
  AND meeting_id = p_meeting_id
  AND is_active = true;
  
  IF v_qr_record IS NULL THEN
    INSERT INTO attendance_logs (meeting_id, user_id, qr_token, action, result, error_message, device_info)
    VALUES (p_meeting_id, v_user_id, p_qr_token, 'scan_attempt', 'invalid_qr', 'QR code not found or inactive', p_device_info);
    RAISE EXCEPTION 'Invalid or inactive QR code';
  END IF;
  
  -- Check if already marked attendance
  IF EXISTS (
    SELECT 1 FROM meeting_attendance
    WHERE meeting_id = p_meeting_id AND user_id = v_user_id
  ) THEN
    INSERT INTO attendance_logs (meeting_id, user_id, qr_token, action, result, error_message, device_info)
    VALUES (p_meeting_id, v_user_id, p_qr_token, 'scan_attempt', 'duplicate', 'Attendance already marked', p_device_info);
    RAISE EXCEPTION 'You have already marked attendance for this meeting';
  END IF;
  
  -- Determine status (present or late)
  v_check_in_time := now();
  
  -- Calculate if late
  IF v_check_in_time > (v_meeting_start_timestamp + (v_grace_period_minutes || ' minutes')::interval) THEN
    v_status := 'late';
  ELSE
    v_status := 'present';
  END IF;
  
  -- Mark attendance
  INSERT INTO meeting_attendance (
    meeting_id, user_id, check_in_time, status, qr_code_id, qr_verified, device_info, is_manual_entry
  ) VALUES (
    p_meeting_id, v_user_id, v_check_in_time, v_status, v_qr_record.id, true, p_device_info, false
  ) RETURNING id INTO v_attendance_id;
  
  -- Log success
  INSERT INTO attendance_logs (meeting_id, user_id, qr_token, action, result, device_info)
  VALUES (p_meeting_id, v_user_id, p_qr_token, 'scan_success', 'success', p_device_info);
  
  -- Return success response
  RETURN jsonb_build_object(
    'success', true,
    'attendance_id', v_attendance_id,
    'status', v_status,
    'check_in_time', v_check_in_time,
    'message', CASE WHEN v_status = 'late' THEN 'Attendance marked (Late)' ELSE 'Attendance marked successfully' END
  );
END;
$$;


ALTER FUNCTION "public"."mark_attendance_qr"("p_meeting_id" "uuid", "p_qr_token" character varying, "p_firebase_uid" "text", "p_device_info" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_meeting_completed"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  UPDATE public.meetings
  SET 
    status = 'completed',
    updated_at = NOW()
  WHERE id = NEW.meeting_id;
  
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."mark_meeting_completed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."resolve_pending_superiors"("p_new_user_id" "uuid", "p_hierarchy_level" integer, "p_organizational_unit_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_resolved_count INT := 0;
  v_org_path TEXT;
BEGIN
  -- Get the hierarchy path of this new user's org unit
  SELECT hierarchy_path INTO v_org_path
  FROM public.organizational_units
  WHERE id = p_organizational_unit_id;

  IF v_org_path IS NULL THEN
    RETURN 0;
  END IF;

  -- Find all users whose:
  -- 1. superior is pending resolution
  -- 2. intended_superior_level matches this new user's level
  -- 3. their org unit is within the same hierarchy path (same branch)
  UPDATE public.users u
  SET
    superior_id = p_new_user_id,
    superior_resolution_status = 'resolved',
    updated_at = NOW()
  FROM public.organizational_units ou
  WHERE u.organizational_unit_id = ou.id
    AND ou.hierarchy_path LIKE v_org_path || '%'
    AND u.superior_resolution_status = 'pending'
    AND u.intended_superior_level = p_hierarchy_level
    AND u.id != p_new_user_id;

  GET DIAGNOSTICS v_resolved_count = ROW_COUNT;

  RETURN v_resolved_count;
END;
$$;


ALTER FUNCTION "public"."resolve_pending_superiors"("p_new_user_id" "uuid", "p_hierarchy_level" integer, "p_organizational_unit_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."resolve_pending_superiors"("p_new_user_id" "uuid", "p_hierarchy_level" integer, "p_organizational_unit_id" "uuid") IS 'Call this after a user activates their account. Finds all lower-level users in the same org branch whose superior was pending and links them to the new user.';



CREATE OR REPLACE FUNCTION "public"."set_hierarchy_level"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    NEW.hierarchy_level := calculate_hierarchy_level(NEW.registration_type);
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_hierarchy_level"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_user_location_from_org_unit"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    org_unit_rec RECORD;
    current_org_id uuid;
BEGIN
    -- Determine which org_unit_id to use
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.organizational_unit_id IS DISTINCT FROM OLD.organizational_unit_id) THEN
        current_org_id := NEW.organizational_unit_id;
    ELSE
        RETURN NEW;
    END IF;
    
    -- If organizational_unit_id is set, sync location data
    IF current_org_id IS NOT NULL THEN
        SELECT * INTO org_unit_rec
        FROM public.organizational_units
        WHERE id = current_org_id;
        
        IF FOUND THEN
            -- Sync denormalized text fields (old schema compatibility)
            NEW.state := org_unit_rec.state_name;
            NEW.division := org_unit_rec.division_name;
            NEW.zone := org_unit_rec.zone_name;
            NEW.cluster := org_unit_rec.cluster_name;
            NEW.mini_cluster := org_unit_rec.mini_cluster_name;
            
            -- Sync specific ID references based on hierarchy_level
            -- State level (5)
            IF NEW.hierarchy_level = 5 THEN
                NEW.state_id := current_org_id;
                NEW.division_id := NULL;
                NEW.zone_id := NULL;
                NEW.cluster_id := NULL;
                NEW.mini_cluster_id := NULL;
                
            -- Division level (4)
            ELSIF NEW.hierarchy_level = 4 THEN
                NEW.division_id := current_org_id;
                -- Get parent state
                SELECT parent_id INTO NEW.state_id 
                FROM public.organizational_units WHERE id = current_org_id;
                NEW.zone_id := NULL;
                NEW.cluster_id := NULL;
                NEW.mini_cluster_id := NULL;
                
            -- Zone level (3)
            ELSIF NEW.hierarchy_level = 3 THEN
                NEW.zone_id := current_org_id;
                -- Get parent division and state
                SELECT parent_id INTO NEW.division_id 
                FROM public.organizational_units WHERE id = current_org_id;
                IF NEW.division_id IS NOT NULL THEN
                    SELECT parent_id INTO NEW.state_id 
                    FROM public.organizational_units WHERE id = NEW.division_id;
                END IF;
                NEW.cluster_id := NULL;
                NEW.mini_cluster_id := NULL;
                
            -- Cluster level (2)
            ELSIF NEW.hierarchy_level = 2 THEN
                NEW.cluster_id := current_org_id;
                -- Get parent zone, division, state
                SELECT parent_id INTO NEW.zone_id 
                FROM public.organizational_units WHERE id = current_org_id;
                IF NEW.zone_id IS NOT NULL THEN
                    SELECT parent_id INTO NEW.division_id 
                    FROM public.organizational_units WHERE id = NEW.zone_id;
                    IF NEW.division_id IS NOT NULL THEN
                        SELECT parent_id INTO NEW.state_id 
                        FROM public.organizational_units WHERE id = NEW.division_id;
                    END IF;
                END IF;
                NEW.mini_cluster_id := NULL;
                
            -- Mini cluster level (1)
            ELSIF NEW.hierarchy_level = 1 THEN
                NEW.mini_cluster_id := current_org_id;
                -- Get all parents
                SELECT parent_id INTO NEW.cluster_id 
                FROM public.organizational_units WHERE id = current_org_id;
                IF NEW.cluster_id IS NOT NULL THEN
                    SELECT parent_id INTO NEW.zone_id 
                    FROM public.organizational_units WHERE id = NEW.cluster_id;
                    IF NEW.zone_id IS NOT NULL THEN
                        SELECT parent_id INTO NEW.division_id 
                        FROM public.organizational_units WHERE id = NEW.zone_id;
                        IF NEW.division_id IS NOT NULL THEN
                            SELECT parent_id INTO NEW.state_id 
                            FROM public.organizational_units WHERE id = NEW.division_id;
                        END IF;
                    END IF;
                END IF;
                
            -- Vibhag level (0) - keep vibhag_id as is
            ELSE
                NULL;
            END IF;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."sync_user_location_from_org_unit"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_vibhag_to_org_unit"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  org_unit_id         uuid;
  parent_mini_cluster_id uuid;
  mapped_status       varchar(50);
BEGIN
  -- Map verification_status values (verified → approved for org unit)
  mapped_status := CASE
    WHEN NEW.verification_status = 'verified' THEN 'approved'
    ELSE NEW.verification_status
  END;

  IF TG_OP = 'INSERT' THEN

    -- ─────────────────────────────────────────────────────────────
    -- PRIORITY 1: Use leader's superior_id to find mini_cluster OU
    -- This is set when leader picks their Mini Cluster Head at
    -- registration — exact, zero ambiguity.
    -- ─────────────────────────────────────────────────────────────
    IF NEW.leader_id IS NOT NULL THEN
      SELECT u.organizational_unit_id
        INTO parent_mini_cluster_id
        FROM public.users u
       WHERE u.id = NEW.leader_id
         AND u.organizational_unit_id IS NOT NULL
         AND u.hierarchy_level = 1   -- confirm it's a mini_cluster level user
       LIMIT 1;
    END IF;

    -- ─────────────────────────────────────────────────────────────
    -- PRIORITY 2: Leader's superior is a Mini Cluster Head
    -- If leader has a superior_id and that superior is L1,
    -- use their org unit instead.
    -- ─────────────────────────────────────────────────────────────
    IF parent_mini_cluster_id IS NULL AND NEW.leader_id IS NOT NULL THEN
      SELECT sup.organizational_unit_id
        INTO parent_mini_cluster_id
        FROM public.users leader_user
        JOIN public.users sup ON sup.id = leader_user.superior_id
       WHERE leader_user.id = NEW.leader_id
         AND sup.hierarchy_level = 1
         AND sup.organizational_unit_id IS NOT NULL
       LIMIT 1;
    END IF;

    -- ─────────────────────────────────────────────────────────────
    -- PRIORITY 3 (fallback): Match by district — old behaviour
    -- Only used when leader registered WITHOUT selecting a
    -- Mini Cluster Head (i.e. none existed at that time).
    -- Picks the most recently created mini_cluster in same district.
    -- ─────────────────────────────────────────────────────────────
    IF parent_mini_cluster_id IS NULL THEN
      SELECT id
        INTO parent_mini_cluster_id
        FROM public.organizational_units
       WHERE unit_type  = 'mini_cluster'
         AND district   = NEW.district
         AND is_active  = true
         AND deleted_at IS NULL
       ORDER BY created_at DESC
       LIMIT 1;
    END IF;

    -- ─────────────────────────────────────────────────────────────
    -- Create corresponding vibhag org unit
    -- parent_mini_cluster_id may still be NULL if no mini_cluster
    -- exists at all — that's fine, it will be linked later via
    -- resolve_pending_superiors() or manual admin action.
    -- ─────────────────────────────────────────────────────────────
    INSERT INTO public.organizational_units (
      unit_code,
      unit_name,
      unit_type,
      parent_id,
      district,
      village,
      head_user_id,
      total_members,
      is_active,
      verification_status,
      link_status,
      created_at,
      updated_at
    ) VALUES (
      'VBG-' || NEW.id::text,
      NEW.vibhag_name,
      'vibhag',
      parent_mini_cluster_id,                              -- exact match or NULL
      NEW.district,
      NULL,
      NEW.leader_id,
      NEW.total_members,
      NEW.is_active,
      mapped_status,
      CASE WHEN parent_mini_cluster_id IS NULL             -- mark link_status honestly
             THEN 'pending_parent'
             ELSE 'active'
      END,
      NEW.created_at,
      NEW.updated_at
    )
    ON CONFLICT (unit_code) DO NOTHING;

  ELSIF TG_OP = 'UPDATE' THEN
    -- Update the corresponding vibhag org unit
    UPDATE public.organizational_units
       SET unit_name          = NEW.vibhag_name,
           district           = NEW.district,
           head_user_id       = NEW.leader_id,
           total_members      = NEW.total_members,
           is_active          = NEW.is_active,
           verification_status = mapped_status,
           updated_at         = NEW.updated_at
     WHERE unit_code = 'VBG-' || NEW.id::text
       AND unit_type = 'vibhag';

  ELSIF TG_OP = 'DELETE' THEN
    -- Soft delete the corresponding vibhag org unit
    UPDATE public.organizational_units
       SET deleted_at = NOW()
     WHERE unit_code = 'VBG-' || OLD.id::text
       AND unit_type = 'vibhag';

  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


ALTER FUNCTION "public"."sync_vibhag_to_org_unit"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_attendance_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_attendance_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_meeting_minutes_timestamp"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_meeting_minutes_timestamp"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_monthly_summary"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  v_year integer;
  v_month integer;
  v_total_days integer;
  v_days_present integer;
  v_days_late integer;
  v_days_absent integer;
  v_days_half_day integer;
  v_days_early_departure integer;
  v_total_minutes integer;
  v_total_overtime integer;
  v_expected_minutes integer;
  v_attendance_pct numeric(5,2);
  v_punctuality_pct numeric(5,2);
BEGIN
  -- Extract year and month from attendance date
  v_year := EXTRACT(YEAR FROM NEW.attendance_date);
  v_month := EXTRACT(MONTH FROM NEW.attendance_date);
  
  -- Calculate metrics for this user's month
  SELECT 
    COUNT(*) FILTER (WHERE attendance_date <= CURRENT_DATE),
    COUNT(*) FILTER (WHERE punch_in_time IS NOT NULL),
    COUNT(*) FILTER (WHERE status = 'late'),
    COUNT(*) FILTER (WHERE status = 'absent'),
    COUNT(*) FILTER (WHERE status = 'half_day'),
    COUNT(*) FILTER (WHERE status = 'early_departure'),
    COALESCE(SUM(working_minutes), 0),
    COALESCE(SUM(overtime_minutes), 0)
  INTO 
    v_total_days,
    v_days_present,
    v_days_late,
    v_days_absent,
    v_days_half_day,
    v_days_early_departure,
    v_total_minutes,
    v_total_overtime
  FROM attendance_records
  WHERE user_id = NEW.user_id
    AND EXTRACT(YEAR FROM attendance_date) = v_year
    AND EXTRACT(MONTH FROM attendance_date) = v_month;
  
  -- Calculate expected working minutes (assuming 8 hours/day)
  v_expected_minutes := v_total_days * 480; -- 8 hours = 480 minutes
  
  -- Calculate percentages
  v_attendance_pct := CASE 
    WHEN v_total_days > 0 THEN ROUND((v_days_present::numeric / v_total_days * 100), 2)
    ELSE 0 
  END;
  
  v_punctuality_pct := CASE 
    WHEN v_days_present > 0 THEN ROUND(((v_days_present - v_days_late)::numeric / v_days_present * 100), 2)
    ELSE 0 
  END;
  
  -- Upsert into summary table
  INSERT INTO attendance_monthly_summary (
    user_id, vibhag_id, year, month,
    total_working_days, days_present, days_absent, days_late, 
    days_half_day, days_early_departure,
    total_working_minutes, total_overtime_minutes, expected_working_minutes,
    attendance_percentage, punctuality_percentage, generated_at
  ) VALUES (
    NEW.user_id, NEW.vibhag_id, v_year, v_month,
    v_total_days, v_days_present, v_days_absent, v_days_late,
    v_days_half_day, v_days_early_departure,
    v_total_minutes, v_total_overtime, v_expected_minutes,
    v_attendance_pct, v_punctuality_pct, now()
  )
  ON CONFLICT (user_id, year, month) DO UPDATE SET
    total_working_days = EXCLUDED.total_working_days,
    days_present = EXCLUDED.days_present,
    days_absent = EXCLUDED.days_absent,
    days_late = EXCLUDED.days_late,
    days_half_day = EXCLUDED.days_half_day,
    days_early_departure = EXCLUDED.days_early_departure,
    total_working_minutes = EXCLUDED.total_working_minutes,
    total_overtime_minutes = EXCLUDED.total_overtime_minutes,
    expected_working_minutes = EXCLUDED.expected_working_minutes,
    attendance_percentage = EXCLUDED.attendance_percentage,
    punctuality_percentage = EXCLUDED.punctuality_percentage,
    generated_at = now();
  
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_monthly_summary"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_org_unit_member_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
  old_unit uuid;
  new_unit uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    new_unit := NEW.organizational_unit_id;
  ELSIF TG_OP = 'UPDATE' THEN
    old_unit := OLD.organizational_unit_id;
    new_unit := NEW.organizational_unit_id;
  ELSIF TG_OP = 'DELETE' THEN
    old_unit := OLD.organizational_unit_id;
  END IF;

  IF old_unit IS NOT NULL AND (TG_OP = 'UPDATE' OR TG_OP = 'DELETE') THEN
    UPDATE public.organizational_units
    SET total_members = (
      SELECT COUNT(*) 
      FROM public.users 
      WHERE organizational_unit_id = old_unit AND is_active = true
    )
    WHERE id = old_unit;
  END IF;

  IF new_unit IS NOT NULL AND (TG_OP = 'INSERT' OR TG_OP = 'UPDATE') THEN
    UPDATE public.organizational_units
    SET total_members = (
      SELECT COUNT(*) 
      FROM public.users 
      WHERE organizational_unit_id = new_unit AND is_active = true
    )
    WHERE id = new_unit;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;


ALTER FUNCTION "public"."update_org_unit_member_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_org_unit_path"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF NEW.parent_id IS NULL THEN
    NEW.hierarchy_path := NEW.id::text;
  ELSE
    SELECT hierarchy_path || '.' || NEW.id::text
    INTO NEW.hierarchy_path
    FROM public.organizational_units
    WHERE id = NEW.parent_id;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_org_unit_path"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_org_unit_path_enhanced"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
DECLARE
    parent_rec RECORD;
BEGIN
    -- Build hierarchy path using unit_code
    IF NEW.parent_id IS NULL THEN
        NEW.hierarchy_path := NEW.unit_code;
    ELSE
        SELECT hierarchy_path INTO NEW.hierarchy_path
        FROM public.organizational_units
        WHERE id = NEW.parent_id;
        
        IF NEW.hierarchy_path IS NOT NULL THEN
            NEW.hierarchy_path := NEW.hierarchy_path || '.' || NEW.unit_code;
        ELSE
            NEW.hierarchy_path := NEW.unit_code;
        END IF;
    END IF;

    -- Inherit parent's location data
    IF NEW.parent_id IS NOT NULL THEN
        SELECT * INTO parent_rec
        FROM public.organizational_units
        WHERE id = NEW.parent_id;
        
        IF FOUND THEN
            -- Inherit all parent location fields
            NEW.state_code := COALESCE(NEW.state_code, parent_rec.state_code);
            NEW.state_name := COALESCE(NEW.state_name, parent_rec.state_name);
            NEW.division_code := COALESCE(NEW.division_code, parent_rec.division_code);
            NEW.division_name := COALESCE(NEW.division_name, parent_rec.division_name);
            NEW.zone_code := COALESCE(NEW.zone_code, parent_rec.zone_code);
            NEW.zone_name := COALESCE(NEW.zone_name, parent_rec.zone_name);
            NEW.cluster_code := COALESCE(NEW.cluster_code, parent_rec.cluster_code);
            NEW.cluster_name := COALESCE(NEW.cluster_name, parent_rec.cluster_name);
            NEW.mini_cluster_code := COALESCE(NEW.mini_cluster_code, parent_rec.mini_cluster_code);
            NEW.mini_cluster_name := COALESCE(NEW.mini_cluster_name, parent_rec.mini_cluster_name);
            
            -- Sync to old text columns for backward compatibility
            NEW.state := parent_rec.state_name;
            NEW.division := parent_rec.division_name;
            NEW.zone := parent_rec.zone_name;
            NEW.cluster := parent_rec.cluster_name;
            NEW.mini_cluster := parent_rec.mini_cluster_name;
        END IF;
    END IF;

    -- Set own fields based on unit_type
    CASE NEW.unit_type
        WHEN 'state' THEN
            NEW.state_code := SPLIT_PART(NEW.unit_code, '.', 1);
            NEW.state_name := NEW.unit_name;
            NEW.state := NEW.unit_name;
            NEW.hierarchy_level := 5;
            
        WHEN 'division' THEN
            NEW.division_code := SPLIT_PART(NEW.unit_code, '.', 2);
            NEW.division_name := NEW.unit_name;
            NEW.division := NEW.unit_name;
            NEW.hierarchy_level := 4;
            
        WHEN 'zone' THEN
            NEW.zone_code := SPLIT_PART(NEW.unit_code, '.', 3);
            NEW.zone_name := NEW.unit_name;
            NEW.zone := NEW.unit_name;
            NEW.hierarchy_level := 3;
            
        WHEN 'cluster' THEN
            NEW.cluster_code := SPLIT_PART(NEW.unit_code, '.', 4);
            NEW.cluster_name := NEW.unit_name;
            NEW.cluster := NEW.unit_name;
            NEW.hierarchy_level := 2;
            
        WHEN 'mini_cluster' THEN
            NEW.mini_cluster_code := SPLIT_PART(NEW.unit_code, '.', 5);
            NEW.mini_cluster_name := NEW.unit_name;
            NEW.mini_cluster := NEW.unit_name;
            NEW.hierarchy_level := 1;
            
        WHEN 'vibhag' THEN
            NEW.hierarchy_level := 0;
            
        ELSE
            NEW.hierarchy_level := 0;
    END CASE;

    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_org_unit_path_enhanced"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_qr_scan_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  IF NEW.result = 'success' AND NEW.action = 'scan_success' THEN
    UPDATE meeting_qr_codes
    SET 
      scan_count = scan_count + 1,
      last_scanned_at = NEW.timestamp
    WHERE qr_token = NEW.qr_token;
  END IF;
  
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_qr_scan_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_user_firebase_uid"("user_id_param" "uuid", "new_firebase_uid" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE users 
  SET auth_uid = new_firebase_uid, updated_at = NOW()
  WHERE id = user_id_param;
END;
$$;


ALTER FUNCTION "public"."update_user_firebase_uid"("user_id_param" "uuid", "new_firebase_uid" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_vibhag_member_count"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    IF TG_OP = 'INSERT' AND NEW.vibhag_id IS NOT NULL THEN
        UPDATE vibhags 
        SET 
            total_members = total_members + 1,
            total_sabhasadhs = CASE 
                WHEN NEW.registration_type = 'sabhasadh' 
                THEN total_sabhasadhs + 1 
                ELSE total_sabhasadhs 
            END,
            has_secretary = CASE 
                WHEN NEW.registration_type = 'secretary' 
                THEN true 
                ELSE has_secretary 
            END,
            has_treasurer = CASE 
                WHEN NEW.registration_type = 'treasurer' 
                THEN true 
                ELSE has_treasurer 
            END,
            updated_at = NOW()
        WHERE id = NEW.vibhag_id;
        
    ELSIF TG_OP = 'DELETE' AND OLD.vibhag_id IS NOT NULL THEN
        UPDATE vibhags 
        SET 
            total_members = GREATEST(0, total_members - 1),
            total_sabhasadhs = CASE 
                WHEN OLD.registration_type = 'sabhasadh' 
                THEN GREATEST(0, total_sabhasadhs - 1)
                ELSE total_sabhasadhs 
            END,
            updated_at = NOW()
        WHERE id = OLD.vibhag_id;
    END IF;
    
    RETURN COALESCE(NEW, OLD);
END;
$$;


ALTER FUNCTION "public"."update_vibhag_member_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_vibhags_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_vibhags_updated_at"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "auth_uid" "text" NOT NULL,
    "phone" "text" NOT NULL,
    "registration_type" "public"."registration_type_enum" NOT NULL,
    "district" "text",
    "village" "text",
    "full_name" "text" NOT NULL,
    "address" "text",
    "email" "text",
    "aadhaar_url" "text",
    "pan_url" "text",
    "photo_url" "text",
    "is_verified" boolean DEFAULT false,
    "verification_status" "public"."verification_status_enum" DEFAULT 'pending'::"public"."verification_status_enum",
    "verified_by" "uuid",
    "verified_at" timestamp with time zone,
    "verification_notes" "text",
    "agreement_accepted" boolean DEFAULT false,
    "agreement_accepted_at" timestamp with time zone,
    "is_active" boolean DEFAULT true,
    "last_login_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "encrypted_recovery_key" "text",
    "recovery_key_salt" "text",
    "pin_hash" "text",
    "refresh_token" "text",
    "refresh_token_expires_at" timestamp with time zone,
    "token_version" integer DEFAULT 1 NOT NULL,
    "dob" "date",
    "gender" "text",
    "leader_id" "uuid",
    "vibhag_id" "uuid",
    "state" "text",
    "division" "text",
    "zone" "text",
    "cluster" "text",
    "mini_cluster" "text",
    "hierarchy_level" integer DEFAULT 0,
    "superior_id" "uuid",
    "organizational_unit_id" "uuid",
    "state_id" "uuid",
    "division_id" "uuid",
    "zone_id" "uuid",
    "cluster_id" "uuid",
    "mini_cluster_id" "uuid",
    "account_status" character varying DEFAULT 'ACTIVE'::character varying,
    "superior_resolution_status" character varying(20) DEFAULT 'resolved'::character varying NOT NULL,
    "intended_superior_level" integer,
    CONSTRAINT "check_agreement_logic" CHECK ((("agreement_accepted" = false) OR (("agreement_accepted" = true) AND ("agreement_accepted_at" IS NOT NULL)))),
    CONSTRAINT "check_email_format" CHECK ((("email" IS NULL) OR ("email" ~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}$'::"text"))),
    CONSTRAINT "check_full_name_length" CHECK ((("char_length"("full_name") >= 2) AND ("char_length"("full_name") <= 255))),
    CONSTRAINT "check_gender_values" CHECK (("gender" = ANY (ARRAY['male'::"text", 'female'::"text"]))),
    CONSTRAINT "check_leader_id_for_members" CHECK (((("registration_type" = ANY (ARRAY['sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum", 'treasurer'::"public"."registration_type_enum"])) AND ("leader_id" IS NOT NULL)) OR ("registration_type" <> ALL (ARRAY['sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum", 'treasurer'::"public"."registration_type_enum"])))),
    CONSTRAINT "check_phone_format" CHECK (("phone" ~ '^\+[1-9]\d{1,14}$'::"text")),
    CONSTRAINT "check_refresh_token_logic" CHECK (((("refresh_token" IS NULL) AND ("refresh_token_expires_at" IS NULL)) OR (("refresh_token" IS NOT NULL) AND ("refresh_token_expires_at" IS NOT NULL)))),
    CONSTRAINT "check_verification_logic" CHECK ((("is_verified" = false) OR (("is_verified" = true) AND ("verified_by" IS NOT NULL) AND ("verified_at" IS NOT NULL)))),
    CONSTRAINT "users_intended_superior_level_check" CHECK ((("intended_superior_level" >= 0) AND ("intended_superior_level" <= 7))),
    CONSTRAINT "users_superior_resolution_status_check" CHECK ((("superior_resolution_status")::"text" = ANY ((ARRAY['resolved'::character varying, 'pending'::character varying])::"text"[])))
);


ALTER TABLE "public"."users" OWNER TO "postgres";


COMMENT ON COLUMN "public"."users"."encrypted_recovery_key" IS 'Encrypted recovery passkey for PIN reset';



COMMENT ON COLUMN "public"."users"."recovery_key_salt" IS 'Salt used for recovery key encryption';



COMMENT ON COLUMN "public"."users"."pin_hash" IS 'Hashed PIN for user authentication';



COMMENT ON COLUMN "public"."users"."refresh_token" IS 'JWT refresh token for maintaining long-term sessions (1 year)';



COMMENT ON COLUMN "public"."users"."refresh_token_expires_at" IS 'Expiration timestamp for refresh token';



COMMENT ON COLUMN "public"."users"."token_version" IS 'Version number for token invalidation - increment to revoke all tokens';



COMMENT ON COLUMN "public"."users"."dob" IS 'Date of birth';



COMMENT ON COLUMN "public"."users"."gender" IS 'Gender: male or female';



COMMENT ON COLUMN "public"."users"."leader_id" IS 'References leader user who manages this member';



COMMENT ON COLUMN "public"."users"."state_id" IS 'For state-level positions - links to organizational_units where unit_type=state';



COMMENT ON COLUMN "public"."users"."division_id" IS 'For division-level positions - links to organizational_units where unit_type=division';



COMMENT ON COLUMN "public"."users"."zone_id" IS 'For zone-level positions - links to organizational_units where unit_type=zone';



COMMENT ON COLUMN "public"."users"."cluster_id" IS 'For cluster-level positions - links to organizational_units where unit_type=cluster';



COMMENT ON COLUMN "public"."users"."mini_cluster_id" IS 'For mini-cluster-level positions - links to organizational_units where unit_type=mini_cluster';



COMMENT ON COLUMN "public"."users"."superior_resolution_status" IS 'resolved = superior_id is correct. pending = superior_id is temp placeholder, awaiting real superior at intended_superior_level to register.';



COMMENT ON COLUMN "public"."users"."intended_superior_level" IS 'The hierarchy_level the real direct superior should be at. Used by resolution job.';



CREATE OR REPLACE VIEW "public"."active_leaders" AS
 SELECT "id",
    "auth_uid" AS "firebase_uid",
    "phone",
    "full_name",
    "district",
    "village",
    "email",
    "is_verified",
    "verification_status",
    "created_at",
    "last_login_at"
   FROM "public"."users"
  WHERE (("registration_type" = 'leader'::"public"."registration_type_enum") AND ("is_active" = true) AND ("deleted_at" IS NULL));


ALTER VIEW "public"."active_leaders" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."attendance_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "punch_type" character varying(10) NOT NULL,
    "result" "public"."punch_result_enum" NOT NULL,
    "latitude" numeric(10,7),
    "longitude" numeric(10,7),
    "accuracy" numeric(6,2),
    "device_id" character varying(255),
    "ip_address" "inet",
    "error_code" character varying(100),
    "error_message" "text",
    "attendance_record_id" "uuid",
    "timestamp" timestamp with time zone DEFAULT "now"() NOT NULL,
    "qr_token" character varying(64),
    "action" character varying,
    "device_info" "jsonb",
    "meeting_id" "uuid",
    CONSTRAINT "attendance_logs_action_check" CHECK ((("action")::"text" = ANY ((ARRAY['scan_attempt'::character varying, 'scan_success'::character varying, 'scan_failed'::character varying, 'manual_mark'::character varying, 'checkout'::character varying])::"text"[])))
);


ALTER TABLE "public"."attendance_logs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."attendance_monthly_summary" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "vibhag_id" "uuid" NOT NULL,
    "year" integer NOT NULL,
    "month" integer NOT NULL,
    "total_working_days" integer NOT NULL,
    "days_present" integer DEFAULT 0,
    "days_absent" integer DEFAULT 0,
    "days_late" integer DEFAULT 0,
    "days_half_day" integer DEFAULT 0,
    "days_early_departure" integer DEFAULT 0,
    "total_working_minutes" integer DEFAULT 0,
    "total_overtime_minutes" integer DEFAULT 0,
    "expected_working_minutes" integer DEFAULT 0,
    "attendance_percentage" numeric(5,2),
    "punctuality_percentage" numeric(5,2),
    "generated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "valid_month" CHECK ((("month" >= 1) AND ("month" <= 12)))
);


ALTER TABLE "public"."attendance_monthly_summary" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."attendance_records" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "vibhag_id" "uuid" NOT NULL,
    "shift_template_id" "uuid",
    "work_location_id" "uuid" NOT NULL,
    "attendance_date" "date" NOT NULL,
    "punch_in_time" timestamp with time zone,
    "punch_in_lat" numeric(10,7),
    "punch_in_lng" numeric(10,7),
    "punch_in_accuracy" numeric(6,2),
    "punch_in_device_id" character varying(255),
    "punch_out_time" timestamp with time zone,
    "punch_out_lat" numeric(10,7),
    "punch_out_lng" numeric(10,7),
    "punch_out_accuracy" numeric(6,2),
    "punch_out_device_id" character varying(255),
    "scheduled_in_time" timestamp with time zone NOT NULL,
    "scheduled_out_time" timestamp with time zone NOT NULL,
    "working_minutes" integer,
    "overtime_minutes" integer DEFAULT 0,
    "status" "public"."attendance_status_enum",
    "is_manual_entry" boolean DEFAULT false,
    "manual_entry_by" "uuid",
    "manual_entry_reason" "text",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "valid_punch_order" CHECK ((("punch_out_time" IS NULL) OR ("punch_out_time" > "punch_in_time")))
);


ALTER TABLE "public"."attendance_records" OWNER TO "postgres";


COMMENT ON COLUMN "public"."attendance_records"."shift_template_id" IS 'Legacy field - nullable since work assignments replaced shift templates';



CREATE TABLE IF NOT EXISTS "public"."audit_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "action" "text" NOT NULL,
    "table_name" "text" NOT NULL,
    "record_id" "uuid",
    "old_data" "jsonb",
    "new_data" "jsonb",
    "ip_address" "inet",
    "user_agent" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."audit_logs" OWNER TO "postgres";


COMMENT ON TABLE "public"."audit_logs" IS 'Audit trail for all critical user actions';



CREATE TABLE IF NOT EXISTS "public"."business_enquiries" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "enquiry_number" character varying NOT NULL,
    "customer_name" character varying(255) NOT NULL,
    "customer_mobile" character varying(15) NOT NULL,
    "customer_address" "text",
    "service_type" character varying(100) NOT NULL,
    "submitted_by" "uuid" NOT NULL,
    "vibhag_id" "uuid" NOT NULL,
    "status" character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "be_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'contacted'::character varying, 'completed'::character varying, 'cancelled'::character varying])::"text"[]))),
    CONSTRAINT "business_enquiries_customer_mobile_check" CHECK ((("customer_mobile")::"text" ~ '^\+91[6-9]\d{9}$'::"text"))
);


ALTER TABLE "public"."business_enquiries" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."grievances" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "grievance_number" character varying NOT NULL,
    "category" character varying(100) NOT NULL,
    "subject" character varying(255) NOT NULL,
    "description" "text" NOT NULL,
    "priority" character varying(20) DEFAULT 'normal'::character varying NOT NULL,
    "submitted_by" "uuid" NOT NULL,
    "vibhag_id" "uuid" NOT NULL,
    "status" character varying(50) DEFAULT 'pending'::character varying NOT NULL,
    "attachments" "jsonb" DEFAULT '[]'::"jsonb",
    "resolved_at" timestamp with time zone,
    "resolved_by" "uuid",
    "resolution_notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "gr_priority_check" CHECK ((("priority")::"text" = ANY ((ARRAY['normal'::character varying, 'urgent'::character varying, 'critical'::character varying])::"text"[]))),
    CONSTRAINT "gr_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['pending'::character varying, 'investigating'::character varying, 'resolved'::character varying, 'closed'::character varying])::"text"[])))
);


ALTER TABLE "public"."grievances" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."leader_enquiries_view" AS
 SELECT "be"."id",
    "be"."enquiry_number",
    "be"."customer_name",
    "be"."customer_mobile",
    "be"."customer_address",
    "be"."service_type",
    "be"."status",
    "be"."created_at",
    "be"."vibhag_id",
    "be"."submitted_by",
    "u"."full_name" AS "submitted_by_name",
    "u"."phone" AS "submitted_by_phone"
   FROM ("public"."business_enquiries" "be"
     JOIN "public"."users" "u" ON (("be"."submitted_by" = "u"."id")));


ALTER VIEW "public"."leader_enquiries_view" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."meeting_attendance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "meeting_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "check_in_time" timestamp with time zone DEFAULT "now"() NOT NULL,
    "check_out_time" timestamp with time zone,
    "status" character varying DEFAULT 'present'::character varying NOT NULL,
    "qr_code_id" "uuid",
    "qr_verified" boolean DEFAULT false,
    "device_info" "jsonb",
    "notes" "text",
    "marked_by" "uuid",
    "is_manual_entry" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "meeting_attendance_status_check" CHECK ((("status")::"text" = ANY ((ARRAY['present'::character varying, 'late'::character varying, 'early_departure'::character varying, 'absent'::character varying])::"text"[])))
);


ALTER TABLE "public"."meeting_attendance" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."meeting_minutes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "meeting_id" "uuid" NOT NULL,
    "actual_attendees" integer NOT NULL,
    "duration" character varying(100) NOT NULL,
    "discussion_points" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "decisions" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."meeting_minutes" OWNER TO "postgres";


COMMENT ON TABLE "public"."meeting_minutes" IS 'Stores meeting minutes - separate from meetings table to maintain data integrity';



COMMENT ON COLUMN "public"."meeting_minutes"."meeting_id" IS 'One-to-one relationship with meetings table';



COMMENT ON COLUMN "public"."meeting_minutes"."discussion_points" IS 'Array of discussion points from the meeting';



COMMENT ON COLUMN "public"."meeting_minutes"."decisions" IS 'Array of decisions made during the meeting';



CREATE TABLE IF NOT EXISTS "public"."meeting_notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "meeting_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "notification_type" character varying NOT NULL,
    "title" character varying NOT NULL,
    "body" "text" NOT NULL,
    "is_read" boolean DEFAULT false,
    "is_sent" boolean DEFAULT false,
    "sent_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "meeting_notifications_notification_type_check" CHECK ((("notification_type")::"text" = ANY (ARRAY['meeting_created'::"text", 'meeting_updated'::"text", 'meeting_cancelled'::"text", 'meeting_reminder'::"text"])))
);


ALTER TABLE "public"."meeting_notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."meeting_qr_codes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "meeting_id" "uuid" NOT NULL,
    "qr_token" character varying(64) NOT NULL,
    "generated_by" "uuid" NOT NULL,
    "is_active" boolean DEFAULT true,
    "scan_count" integer DEFAULT 0,
    "last_scanned_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."meeting_qr_codes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."meetings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "meeting_id" character varying NOT NULL,
    "title" character varying NOT NULL,
    "meeting_type" character varying NOT NULL,
    "scheduled_date" "date" NOT NULL,
    "start_time" time without time zone NOT NULL,
    "end_time" time without time zone NOT NULL,
    "location" character varying NOT NULL,
    "meeting_link" character varying,
    "agenda" "text" NOT NULL,
    "expected_attendees" integer DEFAULT 0,
    "status" character varying DEFAULT 'upcoming'::character varying NOT NULL,
    "created_by" "uuid" NOT NULL,
    "vibhag_id" "uuid" NOT NULL,
    "organizational_unit_id" "uuid",
    "visible_to_hierarchy_level" integer,
    "actual_attendees" integer,
    "duration" character varying,
    "discussion_points" "jsonb" DEFAULT '[]'::"jsonb",
    "decisions" "jsonb" DEFAULT '[]'::"jsonb",
    "minutes_added_at" timestamp with time zone,
    "minutes_added_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "send_to_others" boolean DEFAULT true,
    "notes" "text",
    CONSTRAINT "meetings_meeting_type_check" CHECK ((("meeting_type")::"text" = ANY (ARRAY['group_meeting'::"text", 'special_meeting'::"text", 'training'::"text", 'online_meeting'::"text", 'other'::"text"]))),
    CONSTRAINT "meetings_status_check" CHECK ((("status")::"text" = ANY (ARRAY['upcoming'::"text", 'completed'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."meetings" OWNER TO "postgres";


COMMENT ON COLUMN "public"."meetings"."notes" IS 'Additional notes, cancellation reasons, etc.';



CREATE TABLE IF NOT EXISTS "public"."organizational_units" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "unit_code" character varying NOT NULL,
    "unit_name" character varying NOT NULL,
    "unit_type" character varying NOT NULL,
    "parent_id" "uuid",
    "hierarchy_level" integer DEFAULT 0 NOT NULL,
    "hierarchy_path" "text",
    "state" character varying,
    "division" character varying,
    "zone" character varying,
    "cluster" character varying,
    "mini_cluster" character varying,
    "district" character varying,
    "head_user_id" "uuid",
    "total_members" integer DEFAULT 0,
    "is_active" boolean DEFAULT true,
    "verification_status" character varying DEFAULT 'pending'::character varying,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "state_code" character varying(10),
    "state_name" character varying(100),
    "division_code" character varying(20),
    "division_name" character varying(100),
    "zone_code" character varying(30),
    "zone_name" character varying(100),
    "cluster_code" character varying(40),
    "cluster_name" character varying(100),
    "mini_cluster_code" character varying(50),
    "mini_cluster_name" character varying(100),
    "village" character varying(100),
    "metadata" "jsonb",
    "verified_by" "uuid",
    "verified_at" timestamp with time zone,
    "verification_notes" "text",
    "link_status" "text" DEFAULT 'active'::"text",
    "is_stub" boolean DEFAULT false NOT NULL,
    "stub_created_by" "uuid",
    "stub_resolved_at" timestamp with time zone,
    "original_stub_name" character varying(100),
    CONSTRAINT "organizational_units_link_status_check" CHECK (("link_status" = ANY (ARRAY['active'::"text", 'pending_parent'::"text", 'stub'::"text"]))),
    CONSTRAINT "organizational_units_type_check" CHECK ((("unit_type")::"text" = ANY ((ARRAY['state'::character varying, 'division'::character varying, 'zone'::character varying, 'cluster'::character varying, 'mini_cluster'::character varying, 'vibhag'::character varying])::"text"[]))),
    CONSTRAINT "organizational_units_verification_status_check" CHECK ((("verification_status")::"text" = ANY (ARRAY[('pending'::character varying)::"text", ('approved'::character varying)::"text", ('verified'::character varying)::"text", ('rejected'::character varying)::"text"])))
);


ALTER TABLE "public"."organizational_units" OWNER TO "postgres";


COMMENT ON TABLE "public"."organizational_units" IS 'Unified hierarchical organizational structure supporting all levels from state to vibhag';



COMMENT ON COLUMN "public"."organizational_units"."is_stub" IS 'TRUE = placeholder created because parent level was unknown at invite time. Gets renamed when real head registers.';



COMMENT ON COLUMN "public"."organizational_units"."original_stub_name" IS 'Preserves the auto-generated TBD name for audit trail after the unit is renamed.';



CREATE OR REPLACE VIEW "public"."pending_verifications" AS
 SELECT "id",
    "full_name",
    "phone",
    "registration_type",
    "district",
    "village",
    "created_at",
    "aadhaar_url",
    "pan_url",
    "photo_url"
   FROM "public"."users" "u"
  WHERE (("verification_status" = 'pending'::"public"."verification_status_enum") AND ("deleted_at" IS NULL))
  ORDER BY "created_at";


ALTER VIEW "public"."pending_verifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."refresh_tokens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "token_hash" "text" NOT NULL,
    "device_id" "text",
    "device_name" "text",
    "ip_address" "inet",
    "user_agent" "text",
    "expires_at" timestamp with time zone NOT NULL,
    "revoked" boolean DEFAULT false,
    "revoked_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."refresh_tokens" OWNER TO "postgres";


COMMENT ON TABLE "public"."refresh_tokens" IS 'Store refresh tokens for secure session management';



CREATE TABLE IF NOT EXISTS "public"."user_sessions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "device_id" "text" NOT NULL,
    "device_name" "text",
    "ip_address" "inet",
    "user_agent" "text",
    "last_activity_at" timestamp with time zone DEFAULT "now"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "expires_at" timestamp with time zone NOT NULL
);


ALTER TABLE "public"."user_sessions" OWNER TO "postgres";


COMMENT ON TABLE "public"."user_sessions" IS 'Track active user sessions across devices';



CREATE OR REPLACE VIEW "public"."user_active_sessions" AS
 SELECT "user_id",
    "count"(*) AS "session_count",
    "max"("last_activity_at") AS "last_activity"
   FROM "public"."user_sessions"
  WHERE ("expires_at" > "now"())
  GROUP BY "user_id";


ALTER VIEW "public"."user_active_sessions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_fcm_tokens" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "fcm_token" "text" NOT NULL,
    "device_id" "text",
    "platform" character varying,
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "user_fcm_tokens_platform_check" CHECK ((("platform")::"text" = ANY (ARRAY['android'::"text", 'ios'::"text", 'web'::"text"])))
);


ALTER TABLE "public"."user_fcm_tokens" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_invitations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "invited_by" "uuid" NOT NULL,
    "target_email" "text",
    "target_phone" "text",
    "registration_type" "public"."registration_type_enum" NOT NULL,
    "hierarchy_level" integer NOT NULL,
    "superior_id" "uuid",
    "organizational_unit_id" "uuid",
    "district" "text",
    "village" "text",
    "state" "text",
    "division" "text",
    "zone" "text",
    "cluster" "text",
    "mini_cluster" "text",
    "invitation_token" "text" NOT NULL,
    "token_expires_at" timestamp with time zone NOT NULL,
    "status" "text" DEFAULT 'pending'::"text",
    "metadata" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "accepted_at" timestamp with time zone,
    "stub_org_unit_ids" "jsonb" DEFAULT '[]'::"jsonb",
    "superior_resolution_status" "text" DEFAULT 'resolved'::"text",
    "intended_superior_level" integer,
    CONSTRAINT "check_invitation_contact" CHECK ((("target_email" IS NOT NULL) OR ("target_phone" IS NOT NULL))),
    CONSTRAINT "user_invitations_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'expired'::"text", 'revoked'::"text"]))),
    CONSTRAINT "user_invitations_superior_resolution_status_check" CHECK (("superior_resolution_status" = ANY (ARRAY['resolved'::"text", 'pending'::"text"])))
);


ALTER TABLE "public"."user_invitations" OWNER TO "postgres";


COMMENT ON COLUMN "public"."user_invitations"."stub_org_unit_ids" IS 'Array of org unit IDs that were created as stubs when this invitation was made. e.g. ["uuid-zone", "uuid-cluster"] These get resolved when real heads register.';



CREATE OR REPLACE VIEW "public"."user_statistics" AS
 SELECT "registration_type",
    "verification_status",
    "count"(*) AS "count",
    "count"(*) FILTER (WHERE ("is_active" = true)) AS "active_count",
    "count"(*) FILTER (WHERE ("created_at" > ("now"() - '30 days'::interval))) AS "new_last_30_days"
   FROM "public"."users"
  WHERE ("deleted_at" IS NULL)
  GROUP BY "registration_type", "verification_status";


ALTER VIEW "public"."user_statistics" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."user_work_assignments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "work_location_id" "uuid" NOT NULL,
    "effective_from" "date" DEFAULT CURRENT_DATE NOT NULL,
    "effective_until" "date",
    "assigned_by" "uuid" NOT NULL,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "valid_date_range" CHECK ((("effective_until" IS NULL) OR ("effective_until" >= "effective_from")))
);


ALTER TABLE "public"."user_work_assignments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."verification_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "requested_by" "uuid" NOT NULL,
    "status" "public"."verification_status_enum" DEFAULT 'pending'::"public"."verification_status_enum",
    "notes" "text",
    "reviewed_by" "uuid",
    "reviewed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."verification_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."verification_requests" IS 'Track verification workflow for users';



CREATE TABLE IF NOT EXISTS "public"."vibhags" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vibhag_name" character varying(255) NOT NULL,
    "district" character varying(255) NOT NULL,
    "leader_id" "uuid",
    "total_members" integer DEFAULT 0,
    "total_sabhasadhs" integer DEFAULT 0,
    "has_secretary" boolean DEFAULT false,
    "has_treasurer" boolean DEFAULT false,
    "is_active" boolean DEFAULT true,
    "verification_status" character varying(50) DEFAULT 'pending'::character varying,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "deleted_at" timestamp with time zone
);


ALTER TABLE "public"."vibhags" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."vibhag_details_view" AS
 SELECT "v"."id" AS "vibhag_id",
    "v"."vibhag_name",
    "v"."district",
    "v"."total_members",
    "v"."total_sabhasadhs",
    "v"."has_secretary",
    "v"."has_treasurer",
    "v"."is_active",
    "v"."verification_status",
    "v"."created_at",
    "l"."id" AS "leader_id",
    "l"."full_name" AS "leader_name",
    "l"."phone" AS "leader_phone",
    "l"."is_verified" AS "leader_verified"
   FROM ("public"."vibhags" "v"
     LEFT JOIN "public"."users" "l" ON (("v"."leader_id" = "l"."id")))
  WHERE ("v"."deleted_at" IS NULL);


ALTER VIEW "public"."vibhag_details_view" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."vibhags_compat" AS
 SELECT "ou"."id",
    "ou"."unit_name" AS "vibhag_name",
    COALESCE("ou"."district", "v"."district") AS "district",
    COALESCE("ou"."head_user_id", "v"."leader_id") AS "leader_id",
    "ou"."total_members",
    "v"."total_sabhasadhs",
    "v"."has_secretary",
    "v"."has_treasurer",
    COALESCE("ou"."is_active", "v"."is_active") AS "is_active",
    COALESCE("ou"."verification_status", "v"."verification_status") AS "verification_status",
    COALESCE("ou"."created_at", "v"."created_at") AS "created_at",
    COALESCE("ou"."updated_at", "v"."updated_at") AS "updated_at",
    COALESCE("ou"."deleted_at", "v"."deleted_at") AS "deleted_at"
   FROM ("public"."vibhags" "v"
     LEFT JOIN "public"."organizational_units" "ou" ON (((("ou"."unit_type")::"text" = 'vibhag'::"text") AND (("ou"."unit_code")::"text" = ("v"."id")::"text"))));


ALTER VIEW "public"."vibhags_compat" OWNER TO "postgres";


CREATE OR REPLACE VIEW "public"."vibhags_unified" AS
 SELECT "v"."id",
    COALESCE("ou"."unit_name", "v"."vibhag_name") AS "vibhag_name",
    COALESCE("ou"."district", "v"."district") AS "district",
    COALESCE("ou"."head_user_id", "v"."leader_id") AS "leader_id",
    COALESCE("ou"."total_members", "v"."total_members") AS "total_members",
    "v"."total_sabhasadhs",
    "v"."has_secretary",
    "v"."has_treasurer",
    COALESCE("ou"."is_active", "v"."is_active") AS "is_active",
    COALESCE(
        CASE
            WHEN (("ou"."verification_status")::"text" = 'approved'::"text") THEN 'verified'::character varying
            ELSE "ou"."verification_status"
        END, "v"."verification_status") AS "verification_status",
    COALESCE("ou"."created_at", "v"."created_at") AS "created_at",
    COALESCE("ou"."updated_at", "v"."updated_at") AS "updated_at",
    COALESCE("ou"."deleted_at", "v"."deleted_at") AS "deleted_at",
    "ou"."id" AS "organizational_unit_id",
    "ou"."parent_id",
    "ou"."hierarchy_path"
   FROM ("public"."vibhags" "v"
     LEFT JOIN "public"."organizational_units" "ou" ON (((("ou"."unit_code")::"text" = ('VBG-'::"text" || ("v"."id")::"text")) AND (("ou"."unit_type")::"text" = 'vibhag'::"text"))));


ALTER VIEW "public"."vibhags_unified" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."work_locations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "vibhag_id" "uuid" NOT NULL,
    "location_name" character varying(200) NOT NULL,
    "latitude" numeric(10,7) NOT NULL,
    "longitude" numeric(10,7) NOT NULL,
    "geofence_radius_meters" integer DEFAULT 100 NOT NULL,
    "is_active" boolean DEFAULT true,
    "created_by" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "street" character varying(255),
    "city" character varying(100),
    "state" character varying(100),
    "pincode" character varying(10),
    "default_start_time" time without time zone DEFAULT '10:30:00'::time without time zone,
    "default_end_time" time without time zone DEFAULT '18:00:00'::time without time zone,
    "default_grace_period" integer DEFAULT 15,
    "office_start_time" time without time zone DEFAULT '10:30:00'::time without time zone,
    "office_end_time" time without time zone DEFAULT '18:00:00'::time without time zone,
    "grace_period_minutes" integer DEFAULT 15,
    CONSTRAINT "valid_coordinates" CHECK (((("latitude" >= ('-90'::integer)::numeric) AND ("latitude" <= (90)::numeric)) AND (("longitude" >= ('-180'::integer)::numeric) AND ("longitude" <= (180)::numeric))))
);


ALTER TABLE "public"."work_locations" OWNER TO "postgres";


ALTER TABLE ONLY "public"."attendance_logs"
    ADD CONSTRAINT "attendance_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."attendance_records"
    ADD CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."audit_logs"
    ADD CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."business_enquiries"
    ADD CONSTRAINT "business_enquiries_enquiry_number_key" UNIQUE ("enquiry_number");



ALTER TABLE ONLY "public"."business_enquiries"
    ADD CONSTRAINT "business_enquiries_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."grievances"
    ADD CONSTRAINT "grievances_grievance_number_key" UNIQUE ("grievance_number");



ALTER TABLE ONLY "public"."grievances"
    ADD CONSTRAINT "grievances_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."meeting_attendance"
    ADD CONSTRAINT "meeting_attendance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."meeting_minutes"
    ADD CONSTRAINT "meeting_minutes_meeting_id_key" UNIQUE ("meeting_id");



ALTER TABLE ONLY "public"."meeting_minutes"
    ADD CONSTRAINT "meeting_minutes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."meeting_notifications"
    ADD CONSTRAINT "meeting_notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."meeting_qr_codes"
    ADD CONSTRAINT "meeting_qr_codes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."meeting_qr_codes"
    ADD CONSTRAINT "meeting_qr_codes_qr_token_key" UNIQUE ("qr_token");



ALTER TABLE ONLY "public"."meetings"
    ADD CONSTRAINT "meetings_meeting_id_key" UNIQUE ("meeting_id");



ALTER TABLE ONLY "public"."meetings"
    ADD CONSTRAINT "meetings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."attendance_monthly_summary"
    ADD CONSTRAINT "monthly_summary_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."organizational_units"
    ADD CONSTRAINT "organizational_units_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."organizational_units"
    ADD CONSTRAINT "organizational_units_unit_code_key" UNIQUE ("unit_code");



ALTER TABLE ONLY "public"."refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_token_hash_key" UNIQUE ("token_hash");



ALTER TABLE ONLY "public"."user_work_assignments"
    ADD CONSTRAINT "unique_active_assignment" UNIQUE ("user_id", "effective_from");



ALTER TABLE ONLY "public"."meeting_attendance"
    ADD CONSTRAINT "unique_meeting_user_attendance" UNIQUE ("meeting_id", "user_id");



ALTER TABLE ONLY "public"."attendance_records"
    ADD CONSTRAINT "unique_user_date" UNIQUE ("user_id", "attendance_date");



ALTER TABLE ONLY "public"."user_fcm_tokens"
    ADD CONSTRAINT "unique_user_device" UNIQUE ("user_id", "device_id");



ALTER TABLE ONLY "public"."attendance_monthly_summary"
    ADD CONSTRAINT "unique_user_month" UNIQUE ("user_id", "year", "month");



ALTER TABLE ONLY "public"."vibhags"
    ADD CONSTRAINT "unique_vibhag_location" UNIQUE ("district", "vibhag_name");



ALTER TABLE ONLY "public"."user_fcm_tokens"
    ADD CONSTRAINT "user_fcm_tokens_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_invitations"
    ADD CONSTRAINT "user_invitations_invitation_token_key" UNIQUE ("invitation_token");



ALTER TABLE ONLY "public"."user_invitations"
    ADD CONSTRAINT "user_invitations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_sessions"
    ADD CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_sessions"
    ADD CONSTRAINT "user_sessions_user_id_device_id_key" UNIQUE ("user_id", "device_id");



ALTER TABLE ONLY "public"."user_work_assignments"
    ADD CONSTRAINT "user_work_assignments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_firebase_uid_key" UNIQUE ("auth_uid");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_phone_key" UNIQUE ("phone");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."verification_requests"
    ADD CONSTRAINT "verification_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."vibhags"
    ADD CONSTRAINT "vibhags_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."work_locations"
    ADD CONSTRAINT "work_locations_pkey" PRIMARY KEY ("id");



CREATE INDEX "idx_attendance_check_in_time" ON "public"."meeting_attendance" USING "btree" ("check_in_time");



CREATE INDEX "idx_attendance_logs_meeting_new" ON "public"."attendance_logs" USING "btree" ("meeting_id", "timestamp");



CREATE INDEX "idx_attendance_logs_result_new" ON "public"."attendance_logs" USING "btree" ("result");



CREATE INDEX "idx_attendance_logs_user_new" ON "public"."attendance_logs" USING "btree" ("user_id", "timestamp");



CREATE INDEX "idx_attendance_meeting_id" ON "public"."meeting_attendance" USING "btree" ("meeting_id");



CREATE INDEX "idx_attendance_pending_out" ON "public"."attendance_records" USING "btree" ("user_id") WHERE (("punch_in_time" IS NOT NULL) AND ("punch_out_time" IS NULL));



CREATE INDEX "idx_attendance_status" ON "public"."meeting_attendance" USING "btree" ("status");



CREATE INDEX "idx_attendance_user_date" ON "public"."attendance_records" USING "btree" ("user_id", "attendance_date" DESC);



CREATE INDEX "idx_attendance_user_id" ON "public"."meeting_attendance" USING "btree" ("user_id");



CREATE INDEX "idx_attendance_vibhag_date" ON "public"."attendance_records" USING "btree" ("vibhag_id", "attendance_date" DESC);



CREATE INDEX "idx_audit_logs_action" ON "public"."audit_logs" USING "btree" ("action");



CREATE INDEX "idx_audit_logs_created_at" ON "public"."audit_logs" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_audit_logs_table_record" ON "public"."audit_logs" USING "btree" ("table_name", "record_id");



CREATE INDEX "idx_audit_logs_user_id" ON "public"."audit_logs" USING "btree" ("user_id");



CREATE INDEX "idx_business_enquiries_created_at" ON "public"."business_enquiries" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_business_enquiries_customer_mobile" ON "public"."business_enquiries" USING "btree" ("customer_mobile");



CREATE INDEX "idx_business_enquiries_service_type" ON "public"."business_enquiries" USING "btree" ("service_type");



CREATE INDEX "idx_business_enquiries_status" ON "public"."business_enquiries" USING "btree" ("status");



CREATE INDEX "idx_business_enquiries_submitted_by" ON "public"."business_enquiries" USING "btree" ("submitted_by");



CREATE INDEX "idx_business_enquiries_vibhag_id" ON "public"."business_enquiries" USING "btree" ("vibhag_id");



CREATE INDEX "idx_grievances_category" ON "public"."grievances" USING "btree" ("category");



CREATE INDEX "idx_grievances_created_at" ON "public"."grievances" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_grievances_status" ON "public"."grievances" USING "btree" ("status");



CREATE INDEX "idx_grievances_submitted_by" ON "public"."grievances" USING "btree" ("submitted_by");



CREATE INDEX "idx_grievances_vibhag_id" ON "public"."grievances" USING "btree" ("vibhag_id");



CREATE INDEX "idx_logs_failed" ON "public"."attendance_logs" USING "btree" ("result", "timestamp") WHERE ("result" = 'failed'::"public"."punch_result_enum");



CREATE INDEX "idx_logs_user_time" ON "public"."attendance_logs" USING "btree" ("user_id", "timestamp" DESC);



CREATE INDEX "idx_meeting_minutes_created_by" ON "public"."meeting_minutes" USING "btree" ("created_by");



CREATE INDEX "idx_meeting_minutes_meeting_id" ON "public"."meeting_minutes" USING "btree" ("meeting_id");



CREATE INDEX "idx_meeting_notifications_user" ON "public"."meeting_notifications" USING "btree" ("user_id", "is_read");



CREATE INDEX "idx_meetings_created_by" ON "public"."meetings" USING "btree" ("created_by");



CREATE INDEX "idx_meetings_date" ON "public"."meetings" USING "btree" ("scheduled_date");



CREATE UNIQUE INDEX "idx_one_active_chairman" ON "public"."users" USING "btree" ("registration_type") WHERE (("registration_type" = 'founderChairman'::"public"."registration_type_enum") AND ("is_active" = true) AND ("deleted_at" IS NULL));



CREATE INDEX "idx_org_units_active" ON "public"."organizational_units" USING "btree" ("is_active") WHERE ("is_active" = true);



CREATE INDEX "idx_org_units_cluster_code" ON "public"."organizational_units" USING "btree" ("cluster_code");



CREATE INDEX "idx_org_units_district" ON "public"."organizational_units" USING "btree" ("district");



CREATE INDEX "idx_org_units_division_code" ON "public"."organizational_units" USING "btree" ("division_code");



CREATE INDEX "idx_org_units_head" ON "public"."organizational_units" USING "btree" ("head_user_id");



CREATE INDEX "idx_org_units_hierarchy_path" ON "public"."organizational_units" USING "btree" ("hierarchy_path");



CREATE INDEX "idx_org_units_is_stub" ON "public"."organizational_units" USING "btree" ("is_stub") WHERE ("is_stub" = true);



CREATE INDEX "idx_org_units_level" ON "public"."organizational_units" USING "btree" ("hierarchy_level");



CREATE INDEX "idx_org_units_mini_cluster_code" ON "public"."organizational_units" USING "btree" ("mini_cluster_code");



CREATE INDEX "idx_org_units_parent" ON "public"."organizational_units" USING "btree" ("parent_id");



CREATE INDEX "idx_org_units_state_code" ON "public"."organizational_units" USING "btree" ("state_code");



CREATE INDEX "idx_org_units_type" ON "public"."organizational_units" USING "btree" ("unit_type");



CREATE INDEX "idx_org_units_zone_code" ON "public"."organizational_units" USING "btree" ("zone_code");



CREATE INDEX "idx_qr_meeting_id" ON "public"."meeting_qr_codes" USING "btree" ("meeting_id");



CREATE INDEX "idx_qr_token_active" ON "public"."meeting_qr_codes" USING "btree" ("qr_token", "is_active");



CREATE INDEX "idx_refresh_tokens_expires_at" ON "public"."refresh_tokens" USING "btree" ("expires_at") WHERE ("revoked" = false);



CREATE INDEX "idx_refresh_tokens_token_hash" ON "public"."refresh_tokens" USING "btree" ("token_hash") WHERE ("revoked" = false);



CREATE INDEX "idx_refresh_tokens_user_id" ON "public"."refresh_tokens" USING "btree" ("user_id") WHERE ("revoked" = false);



CREATE INDEX "idx_summary_low_attendance" ON "public"."attendance_monthly_summary" USING "btree" ("attendance_percentage") WHERE ("attendance_percentage" < (80)::numeric);



CREATE INDEX "idx_summary_user_date" ON "public"."attendance_monthly_summary" USING "btree" ("user_id", "year" DESC, "month" DESC);



CREATE INDEX "idx_summary_vibhag_date" ON "public"."attendance_monthly_summary" USING "btree" ("vibhag_id", "year" DESC, "month" DESC);



CREATE INDEX "idx_user_fcm_tokens_user" ON "public"."user_fcm_tokens" USING "btree" ("user_id", "is_active");



CREATE INDEX "idx_user_sessions_expires_at" ON "public"."user_sessions" USING "btree" ("expires_at");



CREATE INDEX "idx_user_sessions_last_activity" ON "public"."user_sessions" USING "btree" ("last_activity_at" DESC);



CREATE INDEX "idx_user_sessions_user_id" ON "public"."user_sessions" USING "btree" ("user_id");



CREATE INDEX "idx_user_work_active" ON "public"."user_work_assignments" USING "btree" ("user_id", "effective_from", "effective_until");



CREATE INDEX "idx_user_work_location" ON "public"."user_work_assignments" USING "btree" ("work_location_id");



CREATE INDEX "idx_users_active" ON "public"."users" USING "btree" ("is_active") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_cluster" ON "public"."users" USING "btree" ("cluster");



CREATE INDEX "idx_users_cluster_id" ON "public"."users" USING "btree" ("cluster_id");



CREATE INDEX "idx_users_created_at" ON "public"."users" USING "btree" ("created_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_district_village" ON "public"."users" USING "btree" ("district", "village") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_division" ON "public"."users" USING "btree" ("division");



CREATE INDEX "idx_users_division_id" ON "public"."users" USING "btree" ("division_id");



CREATE INDEX "idx_users_firebase_uid" ON "public"."users" USING "btree" ("auth_uid") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_has_recovery" ON "public"."users" USING "btree" ("id") WHERE ("encrypted_recovery_key" IS NOT NULL);



CREATE INDEX "idx_users_hierarchy_level" ON "public"."users" USING "btree" ("hierarchy_level");



CREATE INDEX "idx_users_last_login" ON "public"."users" USING "btree" ("last_login_at" DESC) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_leader_hierarchy_optimized" ON "public"."users" USING "btree" ("district", "village", "verification_status", "is_verified", "registration_type", "created_at") WHERE (("deleted_at" IS NULL) AND ("verification_status" = 'pending'::"public"."verification_status_enum") AND ("is_verified" = false) AND ("registration_type" = ANY (ARRAY['sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum", 'treasurer'::"public"."registration_type_enum"])));



CREATE INDEX "idx_users_leader_id" ON "public"."users" USING "btree" ("leader_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_leader_pending" ON "public"."users" USING "btree" ("district", "village", "registration_type", "verification_status", "is_verified", "created_at") WHERE (("verification_status" = 'pending'::"public"."verification_status_enum") AND ("is_verified" = false) AND ("deleted_at" IS NULL) AND ("registration_type" = ANY (ARRAY['sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum", 'treasurer'::"public"."registration_type_enum"])));



CREATE INDEX "idx_users_leader_stats" ON "public"."users" USING "btree" ("district", "village", "registration_type", "verification_status") WHERE (("deleted_at" IS NULL) AND ("registration_type" = ANY (ARRAY['sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum", 'treasurer'::"public"."registration_type_enum"])));



CREATE INDEX "idx_users_leader_verified" ON "public"."users" USING "btree" ("district", "village", "registration_type", "verification_status", "is_verified", "verified_at" DESC) WHERE (("verification_status" = 'approved'::"public"."verification_status_enum") AND ("is_verified" = true) AND ("deleted_at" IS NULL) AND ("registration_type" = ANY (ARRAY['sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum", 'treasurer'::"public"."registration_type_enum"])));



CREATE INDEX "idx_users_leader_verified_optimized" ON "public"."users" USING "btree" ("district", "village", "verification_status", "is_verified", "registration_type", "verified_at" DESC) WHERE (("deleted_at" IS NULL) AND ("verification_status" = 'approved'::"public"."verification_status_enum") AND ("is_verified" = true) AND ("registration_type" = ANY (ARRAY['sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum", 'treasurer'::"public"."registration_type_enum"])));



CREATE INDEX "idx_users_mini_cluster" ON "public"."users" USING "btree" ("mini_cluster");



CREATE INDEX "idx_users_mini_cluster_id" ON "public"."users" USING "btree" ("mini_cluster_id");



CREATE INDEX "idx_users_organizational_unit_id" ON "public"."users" USING "btree" ("organizational_unit_id");



CREATE INDEX "idx_users_phone" ON "public"."users" USING "btree" ("phone") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_pin_hash" ON "public"."users" USING "btree" ("pin_hash") WHERE (("deleted_at" IS NULL) AND ("pin_hash" IS NOT NULL));



CREATE INDEX "idx_users_refresh_token" ON "public"."users" USING "btree" ("refresh_token") WHERE (("deleted_at" IS NULL) AND ("refresh_token" IS NOT NULL));



CREATE INDEX "idx_users_registration_type" ON "public"."users" USING "btree" ("registration_type") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_state" ON "public"."users" USING "btree" ("state");



CREATE INDEX "idx_users_state_id" ON "public"."users" USING "btree" ("state_id");



CREATE INDEX "idx_users_superior_id" ON "public"."users" USING "btree" ("superior_id");



CREATE INDEX "idx_users_superior_pending" ON "public"."users" USING "btree" ("superior_resolution_status", "intended_superior_level") WHERE (("superior_resolution_status")::"text" = 'pending'::"text");



CREATE INDEX "idx_users_token_expires" ON "public"."users" USING "btree" ("refresh_token_expires_at") WHERE (("deleted_at" IS NULL) AND ("refresh_token_expires_at" IS NOT NULL));



CREATE INDEX "idx_users_type_verified" ON "public"."users" USING "btree" ("registration_type", "is_verified") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_verification_pending" ON "public"."users" USING "btree" ("verification_status") WHERE (("verification_status" = 'pending'::"public"."verification_status_enum") AND ("deleted_at" IS NULL));



CREATE INDEX "idx_users_verified" ON "public"."users" USING "btree" ("is_verified") WHERE (("deleted_at" IS NULL) AND ("is_active" = true));



CREATE INDEX "idx_users_vibhag_active" ON "public"."users" USING "btree" ("vibhag_id", "is_active", "is_verified") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_vibhag_id" ON "public"."users" USING "btree" ("vibhag_id") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_vibhag_type" ON "public"."users" USING "btree" ("vibhag_id", "registration_type") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_users_zone" ON "public"."users" USING "btree" ("zone");



CREATE INDEX "idx_users_zone_id" ON "public"."users" USING "btree" ("zone_id");



CREATE INDEX "idx_verification_requests_created_at" ON "public"."verification_requests" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_verification_requests_status" ON "public"."verification_requests" USING "btree" ("status");



CREATE INDEX "idx_verification_requests_user_id" ON "public"."verification_requests" USING "btree" ("user_id");



CREATE INDEX "idx_vibhags_active" ON "public"."vibhags" USING "btree" ("is_active") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vibhags_district" ON "public"."vibhags" USING "btree" ("district") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_vibhags_leader" ON "public"."vibhags" USING "btree" ("leader_id") WHERE ("deleted_at" IS NULL);



CREATE UNIQUE INDEX "idx_vibhags_leader_unique" ON "public"."vibhags" USING "btree" ("leader_id") WHERE (("deleted_at" IS NULL) AND ("leader_id" IS NOT NULL));



CREATE INDEX "idx_vibhags_location" ON "public"."vibhags" USING "btree" ("district", "vibhag_name") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_work_locations_vibhag" ON "public"."work_locations" USING "btree" ("vibhag_id") WHERE ("is_active" = true);



CREATE OR REPLACE TRIGGER "audit_users_changes" AFTER INSERT OR DELETE OR UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."audit_user_changes"();



CREATE OR REPLACE TRIGGER "mark_meeting_completed_trigger" AFTER INSERT ON "public"."meeting_minutes" FOR EACH ROW EXECUTE FUNCTION "public"."mark_meeting_completed"();



CREATE OR REPLACE TRIGGER "meeting_minutes_updated_at" BEFORE UPDATE ON "public"."meeting_minutes" FOR EACH ROW EXECUTE FUNCTION "public"."update_meeting_minutes_timestamp"();



CREATE OR REPLACE TRIGGER "set_enquiry_number" BEFORE INSERT ON "public"."business_enquiries" FOR EACH ROW EXECUTE FUNCTION "public"."generate_enquiry_number"();



CREATE OR REPLACE TRIGGER "trigger_business_enquiries_updated_at" BEFORE UPDATE ON "public"."business_enquiries" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "trigger_generate_enquiry_number" BEFORE INSERT ON "public"."business_enquiries" FOR EACH ROW EXECUTE FUNCTION "public"."generate_enquiry_number"();



CREATE OR REPLACE TRIGGER "trigger_generate_grievance_number" BEFORE INSERT ON "public"."grievances" FOR EACH ROW EXECUTE FUNCTION "public"."generate_grievance_number"();



CREATE OR REPLACE TRIGGER "trigger_grievances_updated_at" BEFORE UPDATE ON "public"."grievances" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "trigger_log_user_changes" AFTER INSERT OR DELETE OR UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."log_user_changes"();



CREATE OR REPLACE TRIGGER "trigger_set_hierarchy_level" BEFORE INSERT OR UPDATE OF "registration_type" ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."set_hierarchy_level"();



CREATE OR REPLACE TRIGGER "trigger_sync_user_location" BEFORE INSERT OR UPDATE OF "organizational_unit_id", "hierarchy_level" ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."sync_user_location_from_org_unit"();



CREATE OR REPLACE TRIGGER "trigger_sync_vibhag_to_org" AFTER INSERT OR DELETE OR UPDATE ON "public"."vibhags" FOR EACH ROW EXECUTE FUNCTION "public"."sync_vibhag_to_org_unit"();



CREATE OR REPLACE TRIGGER "trigger_update_attendance_timestamp" BEFORE UPDATE ON "public"."meeting_attendance" FOR EACH ROW EXECUTE FUNCTION "public"."update_attendance_updated_at"();



CREATE OR REPLACE TRIGGER "trigger_update_monthly_summary" AFTER INSERT OR UPDATE ON "public"."attendance_records" FOR EACH ROW EXECUTE FUNCTION "public"."update_monthly_summary"();



CREATE OR REPLACE TRIGGER "trigger_update_org_unit_path" BEFORE INSERT OR UPDATE OF "parent_id", "unit_code", "unit_type" ON "public"."organizational_units" FOR EACH ROW EXECUTE FUNCTION "public"."update_org_unit_path_enhanced"();



CREATE OR REPLACE TRIGGER "trigger_update_qr_scan_count" AFTER INSERT ON "public"."attendance_logs" FOR EACH ROW EXECUTE FUNCTION "public"."update_qr_scan_count"();



CREATE OR REPLACE TRIGGER "trigger_update_user_org_count" AFTER INSERT OR DELETE OR UPDATE OF "organizational_unit_id", "is_active" ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."update_org_unit_member_count"();



CREATE OR REPLACE TRIGGER "trigger_update_vibhag_count" AFTER INSERT OR DELETE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."update_vibhag_member_count"();



CREATE OR REPLACE TRIGGER "update_users_updated_at" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_vibhags_timestamp" BEFORE UPDATE ON "public"."vibhags" FOR EACH ROW EXECUTE FUNCTION "public"."update_vibhags_updated_at"();



ALTER TABLE ONLY "public"."attendance_logs"
    ADD CONSTRAINT "al_attendance_fkey" FOREIGN KEY ("attendance_record_id") REFERENCES "public"."attendance_records"("id");



ALTER TABLE ONLY "public"."attendance_logs"
    ADD CONSTRAINT "al_user_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."attendance_records"
    ADD CONSTRAINT "ar_location_fkey" FOREIGN KEY ("work_location_id") REFERENCES "public"."work_locations"("id");



ALTER TABLE ONLY "public"."attendance_records"
    ADD CONSTRAINT "ar_manual_by_fkey" FOREIGN KEY ("manual_entry_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."attendance_records"
    ADD CONSTRAINT "ar_user_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."attendance_records"
    ADD CONSTRAINT "ar_vibhag_fkey" FOREIGN KEY ("vibhag_id") REFERENCES "public"."vibhags"("id");



ALTER TABLE ONLY "public"."attendance_logs"
    ADD CONSTRAINT "attendance_logs_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."business_enquiries"
    ADD CONSTRAINT "be_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."business_enquiries"
    ADD CONSTRAINT "be_vibhag_fkey" FOREIGN KEY ("vibhag_id") REFERENCES "public"."vibhags"("id");



ALTER TABLE ONLY "public"."grievances"
    ADD CONSTRAINT "gr_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."grievances"
    ADD CONSTRAINT "gr_submitted_by_fkey" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."grievances"
    ADD CONSTRAINT "gr_vibhag_fkey" FOREIGN KEY ("vibhag_id") REFERENCES "public"."vibhags"("id");



ALTER TABLE ONLY "public"."meeting_attendance"
    ADD CONSTRAINT "ma_marked_by_fkey" FOREIGN KEY ("marked_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."meeting_attendance"
    ADD CONSTRAINT "ma_meeting_fkey" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."meeting_attendance"
    ADD CONSTRAINT "ma_qr_code_fkey" FOREIGN KEY ("qr_code_id") REFERENCES "public"."meeting_qr_codes"("id");



ALTER TABLE ONLY "public"."meeting_attendance"
    ADD CONSTRAINT "ma_user_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."meeting_minutes"
    ADD CONSTRAINT "meeting_minutes_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."meeting_minutes"
    ADD CONSTRAINT "meeting_minutes_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."meetings"
    ADD CONSTRAINT "meetings_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."meetings"
    ADD CONSTRAINT "meetings_minutes_added_by_fkey" FOREIGN KEY ("minutes_added_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."meetings"
    ADD CONSTRAINT "meetings_organizational_unit_fkey" FOREIGN KEY ("organizational_unit_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."meetings"
    ADD CONSTRAINT "meetings_vibhag_fkey" FOREIGN KEY ("vibhag_id") REFERENCES "public"."vibhags"("id");



ALTER TABLE ONLY "public"."meeting_notifications"
    ADD CONSTRAINT "mn_meeting_fkey" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."meeting_notifications"
    ADD CONSTRAINT "mn_user_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."meeting_qr_codes"
    ADD CONSTRAINT "mqr_generated_by_fkey" FOREIGN KEY ("generated_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."meeting_qr_codes"
    ADD CONSTRAINT "mqr_meeting_fkey" FOREIGN KEY ("meeting_id") REFERENCES "public"."meetings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."attendance_monthly_summary"
    ADD CONSTRAINT "ms_user_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."attendance_monthly_summary"
    ADD CONSTRAINT "ms_vibhag_fkey" FOREIGN KEY ("vibhag_id") REFERENCES "public"."vibhags"("id");



ALTER TABLE ONLY "public"."organizational_units"
    ADD CONSTRAINT "organizational_units_head_user_id_fkey" FOREIGN KEY ("head_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."organizational_units"
    ADD CONSTRAINT "organizational_units_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."organizational_units"
    ADD CONSTRAINT "organizational_units_stub_created_by_fkey" FOREIGN KEY ("stub_created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."organizational_units"
    ADD CONSTRAINT "organizational_units_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."refresh_tokens"
    ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_fcm_tokens"
    ADD CONSTRAINT "user_fcm_tokens_user_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_invitations"
    ADD CONSTRAINT "user_invitations_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."user_invitations"
    ADD CONSTRAINT "user_invitations_organizational_unit_id_fkey" FOREIGN KEY ("organizational_unit_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."user_invitations"
    ADD CONSTRAINT "user_invitations_superior_id_fkey" FOREIGN KEY ("superior_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."user_sessions"
    ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_cluster_id_fkey" FOREIGN KEY ("cluster_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_division_id_fkey" FOREIGN KEY ("division_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_leader_id_fkey" FOREIGN KEY ("leader_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_mini_cluster_id_fkey" FOREIGN KEY ("mini_cluster_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_organizational_unit_id_fkey" FOREIGN KEY ("organizational_unit_id") REFERENCES "public"."organizational_units"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_superior_id_fkey" FOREIGN KEY ("superior_id") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_vibhag_id_fkey" FOREIGN KEY ("vibhag_id") REFERENCES "public"."vibhags"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "public"."organizational_units"("id");



ALTER TABLE ONLY "public"."user_work_assignments"
    ADD CONSTRAINT "uwa_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."user_work_assignments"
    ADD CONSTRAINT "uwa_location_fkey" FOREIGN KEY ("work_location_id") REFERENCES "public"."work_locations"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."user_work_assignments"
    ADD CONSTRAINT "uwa_user_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."verification_requests"
    ADD CONSTRAINT "verification_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."verification_requests"
    ADD CONSTRAINT "verification_requests_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."verification_requests"
    ADD CONSTRAINT "verification_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."vibhags"
    ADD CONSTRAINT "vibhags_leader_id_fkey" FOREIGN KEY ("leader_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."work_locations"
    ADD CONSTRAINT "work_locations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."work_locations"
    ADD CONSTRAINT "work_locations_vibhag_fkey" FOREIGN KEY ("vibhag_id") REFERENCES "public"."vibhags"("id");



CREATE POLICY "Authenticated users can insert meeting minutes" ON "public"."meeting_minutes" FOR INSERT TO "authenticated" WITH CHECK (true);



CREATE POLICY "Leaders can update grievances" ON "public"."grievances" FOR UPDATE USING (("vibhag_id" IN ( SELECT "v"."id"
   FROM "public"."vibhags" "v"
  WHERE ("v"."leader_id" = "auth"."uid"()))));



CREATE POLICY "Leaders can view vibhag enquiries" ON "public"."business_enquiries" FOR SELECT USING (("vibhag_id" IN ( SELECT "users"."vibhag_id"
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."registration_type" = 'leader'::"public"."registration_type_enum")))));



CREATE POLICY "Sabhasadh can insert enquiries" ON "public"."business_enquiries" FOR INSERT WITH CHECK (("submitted_by" = ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text"))));



CREATE POLICY "Sabhasadh can view own enquiries" ON "public"."business_enquiries" FOR SELECT USING (("submitted_by" IN ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text"))));



CREATE POLICY "Top management can delete meeting minutes" ON "public"."meeting_minutes" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."id" = "auth"."uid"()) AND ("users"."hierarchy_level" <= 2)))));



CREATE POLICY "Users can create enquiries" ON "public"."business_enquiries" FOR INSERT WITH CHECK ((("submitted_by" = "auth"."uid"()) AND ("vibhag_id" IN ( SELECT "users"."vibhag_id"
   FROM "public"."users"
  WHERE ("users"."id" = "auth"."uid"())))));



CREATE POLICY "Users can create grievances" ON "public"."grievances" FOR INSERT WITH CHECK ((("submitted_by" = "auth"."uid"()) AND ("vibhag_id" IN ( SELECT "users"."vibhag_id"
   FROM "public"."users"
  WHERE ("users"."id" = "auth"."uid"())))));



CREATE POLICY "Users can delete recent enquiries" ON "public"."business_enquiries" FOR DELETE USING ((("submitted_by" = "auth"."uid"()) AND ("created_at" > ("now"() - '24:00:00'::interval))));



CREATE POLICY "Users can delete recent grievances" ON "public"."grievances" FOR DELETE USING ((("submitted_by" = "auth"."uid"()) AND ("created_at" > ("now"() - '24:00:00'::interval))));



CREATE POLICY "Users can update their meeting minutes" ON "public"."meeting_minutes" FOR UPDATE TO "authenticated" USING (("created_by" = "auth"."uid"()));



CREATE POLICY "Users can view enquiries from their vibhag" ON "public"."business_enquiries" FOR SELECT USING (("vibhag_id" IN ( SELECT "users"."vibhag_id"
   FROM "public"."users"
  WHERE ("users"."id" = "auth"."uid"()))));



CREATE POLICY "Users can view grievances from their vibhag" ON "public"."grievances" FOR SELECT USING (("vibhag_id" IN ( SELECT "users"."vibhag_id"
   FROM "public"."users"
  WHERE ("users"."id" = "auth"."uid"()))));



CREATE POLICY "Users can view meeting minutes" ON "public"."meeting_minutes" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Users manage own tokens" ON "public"."user_fcm_tokens" USING (("user_id" IN ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text")))) WITH CHECK (("user_id" IN ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text"))));



CREATE POLICY "Users read same vibhag tokens" ON "public"."user_fcm_tokens" FOR SELECT USING (("user_id" IN ( SELECT "u2"."id"
   FROM ("public"."users" "u1"
     JOIN "public"."users" "u2" ON (("u2"."vibhag_id" = "u1"."vibhag_id")))
  WHERE (("u1"."auth_uid" = ("auth"."uid"())::"text") AND ("u2"."vibhag_id" IS NOT NULL)))));



CREATE POLICY "Users see own notifications" ON "public"."meeting_notifications" FOR SELECT USING (("user_id" IN ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text"))));



ALTER TABLE "public"."attendance_records" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "attendance_rpc_access" ON "public"."meeting_attendance" USING (true);



CREATE POLICY "audit_logs_service_role" ON "public"."audit_logs" TO "service_role" USING (true);



ALTER TABLE "public"."business_enquiries" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."grievances" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "leaders_can_manage_vibhag" ON "public"."vibhags" USING ((("leader_id" = ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text"))) OR (EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."hierarchy_level" >= 4))))));



CREATE POLICY "logs_rpc_access" ON "public"."attendance_logs" USING (true);



ALTER TABLE "public"."meeting_attendance" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."meeting_minutes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "meeting_minutes_delete_policy" ON "public"."meeting_minutes" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meeting_minutes"."created_by")))));



CREATE POLICY "meeting_minutes_insert_policy" ON "public"."meeting_minutes" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM ("public"."meetings" "m"
     JOIN "public"."users" "u" ON (("u"."auth_uid" = ("auth"."uid"())::"text")))
  WHERE (("m"."id" = "meeting_minutes"."meeting_id") AND ("u"."vibhag_id" = "m"."vibhag_id") AND ("u"."id" = "meeting_minutes"."created_by")))));



CREATE POLICY "meeting_minutes_select_policy" ON "public"."meeting_minutes" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM ("public"."meetings" "m"
     JOIN "public"."users" "u" ON (("u"."auth_uid" = ("auth"."uid"())::"text")))
  WHERE (("m"."id" = "meeting_minutes"."meeting_id") AND (("u"."id" = "m"."created_by") OR ("u"."vibhag_id" = "m"."vibhag_id"))))));



CREATE POLICY "meeting_minutes_update_policy" ON "public"."meeting_minutes" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meeting_minutes"."created_by"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meeting_minutes"."created_by")))));



ALTER TABLE "public"."meeting_notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "meeting_notifications_delete_policy" ON "public"."meeting_notifications" FOR DELETE USING ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meeting_notifications"."user_id")))));



CREATE POLICY "meeting_notifications_insert_policy" ON "public"."meeting_notifications" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM ("public"."meetings" "m"
     JOIN "public"."users" "u" ON (("u"."id" = "meeting_notifications"."user_id")))
  WHERE (("m"."id" = "meeting_notifications"."meeting_id") AND ("u"."vibhag_id" = "m"."vibhag_id")))));



CREATE POLICY "meeting_notifications_select_policy" ON "public"."meeting_notifications" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meeting_notifications"."user_id")))));



CREATE POLICY "meeting_notifications_update_policy" ON "public"."meeting_notifications" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meeting_notifications"."user_id"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meeting_notifications"."user_id")))));



ALTER TABLE "public"."meeting_qr_codes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "meetings_insert_policy" ON "public"."meetings" FOR INSERT WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."id" = "meetings"."created_by") AND ("users"."vibhag_id" IS NOT NULL) AND ("users"."vibhag_id" <> '00000000-0000-0000-0000-000000000000'::"uuid")))));



CREATE POLICY "meetings_select_policy" ON "public"."meetings" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND (("users"."id" = "meetings"."created_by") OR ("users"."vibhag_id" = "meetings"."vibhag_id"))))));



CREATE POLICY "qr_codes_rpc_access" ON "public"."meeting_qr_codes" USING (true);



ALTER TABLE "public"."refresh_tokens" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "refresh_tokens_service_role" ON "public"."refresh_tokens" TO "service_role" USING (true);



ALTER TABLE "public"."user_fcm_tokens" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_sessions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "user_sessions_service_role" ON "public"."user_sessions" TO "service_role" USING (true);



ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "users_all_service_role" ON "public"."users" TO "service_role" USING (true) WITH CHECK (true);



CREATE POLICY "users_can_register_below_their_level" ON "public"."users" FOR INSERT WITH CHECK (((("auth"."uid"() IS NULL) AND ("registration_type" = ANY (ARRAY['leader'::"public"."registration_type_enum", 'sabhasadh'::"public"."registration_type_enum", 'secretary'::"public"."registration_type_enum"]))) OR (("auth"."uid"() IS NOT NULL) AND ("hierarchy_level" < "public"."get_user_hierarchy_level"(("auth"."uid"())::"text"))) OR (("auth"."uid"() IS NOT NULL) AND ("public"."get_user_registration_type"(("auth"."uid"())::"text") = 'founderChairman'::"public"."registration_type_enum"))));



CREATE POLICY "users_can_update_subordinates" ON "public"."users" FOR UPDATE USING ((("auth_uid" = ("auth"."uid"())::"text") OR ("superior_id" = ( SELECT "get_current_user_info"."user_id"
   FROM "public"."get_current_user_info"() "get_current_user_info"("user_id", "firebase_uid", "registration_type", "vibhag_id", "superior_id"))))) WITH CHECK ((("auth_uid" = ("auth"."uid"())::"text") OR ("superior_id" = ( SELECT "get_current_user_info"."user_id"
   FROM "public"."get_current_user_info"() "get_current_user_info"("user_id", "firebase_uid", "registration_type", "vibhag_id", "superior_id")))));



CREATE POLICY "users_can_view_subordinates" ON "public"."users" FOR SELECT USING ((("auth_uid" = ("auth"."uid"())::"text") OR ("superior_id" = ( SELECT "get_current_user_info"."user_id"
   FROM "public"."get_current_user_info"() "get_current_user_info"("user_id", "firebase_uid", "registration_type", "vibhag_id", "superior_id"))) OR (("vibhag_id" IS NOT NULL) AND ("vibhag_id" = ( SELECT "get_current_user_info"."vibhag_id"
   FROM "public"."get_current_user_info"() "get_current_user_info"("user_id", "firebase_uid", "registration_type", "vibhag_id", "superior_id"))) AND (EXISTS ( SELECT 1
   FROM "public"."get_current_user_info"() "get_current_user_info"("user_id", "firebase_uid", "registration_type", "vibhag_id", "superior_id")
  WHERE ("get_current_user_info"."registration_type" = 'leader'::"text"))))));



CREATE POLICY "users_manage_grievances" ON "public"."grievances" USING ((("submitted_by" = ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text"))) OR (EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."hierarchy_level" >= 3))))));



CREATE POLICY "users_manage_own_attendance" ON "public"."attendance_records" USING ((("user_id" = ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."auth_uid" = ("auth"."uid"())::"text"))) OR ("user_id" IN ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."superior_id" = ( SELECT "users_1"."id"
           FROM "public"."users" "users_1"
          WHERE ("users_1"."auth_uid" = ("auth"."uid"())::"text"))))) OR ("user_id" IN ( SELECT "users"."id"
   FROM "public"."users"
  WHERE ("users"."leader_id" = ( SELECT "users_1"."id"
           FROM "public"."users" "users_1"
          WHERE ("users_1"."auth_uid" = ("auth"."uid"())::"text"))))) OR (EXISTS ( SELECT 1
   FROM "public"."users"
  WHERE (("users"."auth_uid" = ("auth"."uid"())::"text") AND ("users"."hierarchy_level" >= 2))))));



ALTER TABLE "public"."verification_requests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "verification_requests_service_role" ON "public"."verification_requests" TO "service_role" USING (true);



ALTER TABLE "public"."vibhags" ENABLE ROW LEVEL SECURITY;


GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";



GRANT ALL ON FUNCTION "public"."audit_user_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."audit_user_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."audit_user_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."calculate_hierarchy_level"("reg_type" "public"."registration_type_enum") TO "anon";
GRANT ALL ON FUNCTION "public"."calculate_hierarchy_level"("reg_type" "public"."registration_type_enum") TO "authenticated";
GRANT ALL ON FUNCTION "public"."calculate_hierarchy_level"("reg_type" "public"."registration_type_enum") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_access_meeting"("p_meeting_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_access_meeting"("p_meeting_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_meeting"("p_meeting_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."can_access_user"("target_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."can_access_user"("target_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_access_user"("target_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."check_meeting_has_minutes"("p_meeting_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."check_meeting_has_minutes"("p_meeting_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."check_meeting_has_minutes"("p_meeting_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."claim_stub_org_unit"("p_stub_id" "uuid", "p_real_name" character varying, "p_head_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."claim_stub_org_unit"("p_stub_id" "uuid", "p_real_name" character varying, "p_head_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."claim_stub_org_unit"("p_stub_id" "uuid", "p_real_name" character varying, "p_head_user_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."clean_expired_refresh_tokens"() TO "anon";
GRANT ALL ON FUNCTION "public"."clean_expired_refresh_tokens"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."clean_expired_refresh_tokens"() TO "service_role";



GRANT ALL ON FUNCTION "public"."clean_expired_sessions"() TO "anon";
GRANT ALL ON FUNCTION "public"."clean_expired_sessions"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."clean_expired_sessions"() TO "service_role";



GRANT ALL ON FUNCTION "public"."cleanup_expired_qr_codes"() TO "anon";
GRANT ALL ON FUNCTION "public"."cleanup_expired_qr_codes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."cleanup_expired_qr_codes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."create_meeting"("meeting_data" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."create_meeting"("meeting_data" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_meeting"("meeting_data" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."create_stub_chain_if_needed"("p_target_level" integer, "p_known_names" "jsonb", "p_created_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."create_stub_chain_if_needed"("p_target_level" integer, "p_known_names" "jsonb", "p_created_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_stub_chain_if_needed"("p_target_level" integer, "p_known_names" "jsonb", "p_created_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."debug_user_meeting_access"() TO "anon";
GRANT ALL ON FUNCTION "public"."debug_user_meeting_access"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."debug_user_meeting_access"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fetch_meetings_for_user"("p_firebase_uid" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."fetch_meetings_for_user"("p_firebase_uid" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."fetch_meetings_for_user"("p_firebase_uid" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_enquiry_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_enquiry_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_enquiry_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_grievance_number"() TO "anon";
GRANT ALL ON FUNCTION "public"."generate_grievance_number"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_grievance_number"() TO "service_role";



GRANT ALL ON FUNCTION "public"."generate_meeting_qr"("p_meeting_id" "uuid", "p_firebase_uid" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."generate_meeting_qr"("p_meeting_id" "uuid", "p_firebase_uid" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."generate_meeting_qr"("p_meeting_id" "uuid", "p_firebase_uid" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_all_meeting_minutes_for_vibhag"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_all_meeting_minutes_for_vibhag"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_all_meeting_minutes_for_vibhag"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_current_user_info"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_current_user_info"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_current_user_info"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_descendant_org_units"("parent_unit_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_descendant_org_units"("parent_unit_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_descendant_org_units"("parent_unit_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_meeting_attendance_list"("p_meeting_id" "uuid", "p_firebase_uid" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_meeting_attendance_list"("p_meeting_id" "uuid", "p_firebase_uid" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_meeting_attendance_list"("p_meeting_id" "uuid", "p_firebase_uid" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_meeting_minutes_by_meeting_id"("p_meeting_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_meeting_minutes_by_meeting_id"("p_meeting_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_meeting_minutes_by_meeting_id"("p_meeting_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_meeting_minutes_with_creator"("p_meeting_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_meeting_minutes_with_creator"("p_meeting_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_meeting_minutes_with_creator"("p_meeting_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_org_unit_by_path"("p_state" character varying, "p_division" character varying, "p_zone" character varying, "p_cluster" character varying, "p_mini_cluster" character varying) TO "anon";
GRANT ALL ON FUNCTION "public"."get_org_unit_by_path"("p_state" character varying, "p_division" character varying, "p_zone" character varying, "p_cluster" character varying, "p_mini_cluster" character varying) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_org_unit_by_path"("p_state" character varying, "p_division" character varying, "p_zone" character varying, "p_cluster" character varying, "p_mini_cluster" character varying) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_attendance_history"("p_firebase_uid" "text", "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_attendance_history"("p_firebase_uid" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_attendance_history"("p_firebase_uid" "text", "p_limit" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_by_firebase_uid"("firebase_uid_param" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_by_firebase_uid"("firebase_uid_param" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_by_firebase_uid"("firebase_uid_param" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_by_phone"("phone_param" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_by_phone"("phone_param" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_by_phone"("phone_param" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_hierarchy_level"("firebase_uid_param" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_hierarchy_level"("firebase_uid_param" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_hierarchy_level"("firebase_uid_param" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_registration_type"("firebase_uid_param" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_registration_type"("firebase_uid_param" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_registration_type"("firebase_uid_param" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."get_user_vibhag_id"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_user_vibhag_id"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_user_vibhag_id"() TO "service_role";



GRANT ALL ON FUNCTION "public"."get_users_in_org_hierarchy"("parent_unit_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."get_users_in_org_hierarchy"("parent_unit_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_users_in_org_hierarchy"("parent_unit_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."has_meeting_minutes"("p_meeting_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."has_meeting_minutes"("p_meeting_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_meeting_minutes"("p_meeting_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."insert_meeting_minutes"("p_meeting_id" "uuid", "p_actual_attendees" integer, "p_duration" "text", "p_discussion_points" "jsonb", "p_decisions" "jsonb", "p_created_by" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."insert_meeting_minutes"("p_meeting_id" "uuid", "p_actual_attendees" integer, "p_duration" "text", "p_discussion_points" "jsonb", "p_decisions" "jsonb", "p_created_by" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."insert_meeting_minutes"("p_meeting_id" "uuid", "p_actual_attendees" integer, "p_duration" "text", "p_discussion_points" "jsonb", "p_decisions" "jsonb", "p_created_by" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."log_user_changes"() TO "anon";
GRANT ALL ON FUNCTION "public"."log_user_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."log_user_changes"() TO "service_role";



GRANT ALL ON FUNCTION "public"."mark_attendance_qr"("p_meeting_id" "uuid", "p_qr_token" character varying, "p_firebase_uid" "text", "p_device_info" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."mark_attendance_qr"("p_meeting_id" "uuid", "p_qr_token" character varying, "p_firebase_uid" "text", "p_device_info" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_attendance_qr"("p_meeting_id" "uuid", "p_qr_token" character varying, "p_firebase_uid" "text", "p_device_info" "jsonb") TO "service_role";



GRANT ALL ON FUNCTION "public"."mark_meeting_completed"() TO "anon";
GRANT ALL ON FUNCTION "public"."mark_meeting_completed"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_meeting_completed"() TO "service_role";



GRANT ALL ON FUNCTION "public"."resolve_pending_superiors"("p_new_user_id" "uuid", "p_hierarchy_level" integer, "p_organizational_unit_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."resolve_pending_superiors"("p_new_user_id" "uuid", "p_hierarchy_level" integer, "p_organizational_unit_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."resolve_pending_superiors"("p_new_user_id" "uuid", "p_hierarchy_level" integer, "p_organizational_unit_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_hierarchy_level"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_hierarchy_level"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_hierarchy_level"() TO "service_role";



GRANT ALL ON FUNCTION "public"."sync_user_location_from_org_unit"() TO "anon";
GRANT ALL ON FUNCTION "public"."sync_user_location_from_org_unit"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_user_location_from_org_unit"() TO "service_role";



GRANT ALL ON FUNCTION "public"."sync_vibhag_to_org_unit"() TO "anon";
GRANT ALL ON FUNCTION "public"."sync_vibhag_to_org_unit"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."sync_vibhag_to_org_unit"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_attendance_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_attendance_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_attendance_updated_at"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_meeting_minutes_timestamp"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_meeting_minutes_timestamp"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_meeting_minutes_timestamp"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_monthly_summary"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_monthly_summary"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_monthly_summary"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_org_unit_member_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_org_unit_member_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_org_unit_member_count"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_org_unit_path"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_org_unit_path"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_org_unit_path"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_org_unit_path_enhanced"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_org_unit_path_enhanced"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_org_unit_path_enhanced"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_qr_scan_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_qr_scan_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_qr_scan_count"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_user_firebase_uid"("user_id_param" "uuid", "new_firebase_uid" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."update_user_firebase_uid"("user_id_param" "uuid", "new_firebase_uid" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_user_firebase_uid"("user_id_param" "uuid", "new_firebase_uid" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."update_vibhag_member_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_vibhag_member_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_vibhag_member_count"() TO "service_role";



GRANT ALL ON FUNCTION "public"."update_vibhags_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."update_vibhags_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_vibhags_updated_at"() TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "anon";
GRANT ALL ON TABLE "public"."users" TO "authenticated";
GRANT ALL ON TABLE "public"."users" TO "service_role";



GRANT ALL ON TABLE "public"."active_leaders" TO "anon";
GRANT ALL ON TABLE "public"."active_leaders" TO "authenticated";
GRANT ALL ON TABLE "public"."active_leaders" TO "service_role";



GRANT ALL ON TABLE "public"."attendance_logs" TO "anon";
GRANT ALL ON TABLE "public"."attendance_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."attendance_logs" TO "service_role";



GRANT ALL ON TABLE "public"."attendance_monthly_summary" TO "anon";
GRANT ALL ON TABLE "public"."attendance_monthly_summary" TO "authenticated";
GRANT ALL ON TABLE "public"."attendance_monthly_summary" TO "service_role";



GRANT ALL ON TABLE "public"."attendance_records" TO "anon";
GRANT ALL ON TABLE "public"."attendance_records" TO "authenticated";
GRANT ALL ON TABLE "public"."attendance_records" TO "service_role";



GRANT ALL ON TABLE "public"."audit_logs" TO "anon";
GRANT ALL ON TABLE "public"."audit_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_logs" TO "service_role";



GRANT ALL ON TABLE "public"."business_enquiries" TO "anon";
GRANT ALL ON TABLE "public"."business_enquiries" TO "authenticated";
GRANT ALL ON TABLE "public"."business_enquiries" TO "service_role";



GRANT ALL ON TABLE "public"."grievances" TO "anon";
GRANT ALL ON TABLE "public"."grievances" TO "authenticated";
GRANT ALL ON TABLE "public"."grievances" TO "service_role";



GRANT ALL ON TABLE "public"."leader_enquiries_view" TO "anon";
GRANT ALL ON TABLE "public"."leader_enquiries_view" TO "authenticated";
GRANT ALL ON TABLE "public"."leader_enquiries_view" TO "service_role";



GRANT ALL ON TABLE "public"."meeting_attendance" TO "anon";
GRANT ALL ON TABLE "public"."meeting_attendance" TO "authenticated";
GRANT ALL ON TABLE "public"."meeting_attendance" TO "service_role";



GRANT ALL ON TABLE "public"."meeting_minutes" TO "anon";
GRANT ALL ON TABLE "public"."meeting_minutes" TO "authenticated";
GRANT ALL ON TABLE "public"."meeting_minutes" TO "service_role";



GRANT ALL ON TABLE "public"."meeting_notifications" TO "anon";
GRANT ALL ON TABLE "public"."meeting_notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."meeting_notifications" TO "service_role";



GRANT ALL ON TABLE "public"."meeting_qr_codes" TO "anon";
GRANT ALL ON TABLE "public"."meeting_qr_codes" TO "authenticated";
GRANT ALL ON TABLE "public"."meeting_qr_codes" TO "service_role";



GRANT ALL ON TABLE "public"."meetings" TO "anon";
GRANT ALL ON TABLE "public"."meetings" TO "authenticated";
GRANT ALL ON TABLE "public"."meetings" TO "service_role";



GRANT ALL ON TABLE "public"."organizational_units" TO "anon";
GRANT ALL ON TABLE "public"."organizational_units" TO "authenticated";
GRANT ALL ON TABLE "public"."organizational_units" TO "service_role";



GRANT ALL ON TABLE "public"."pending_verifications" TO "anon";
GRANT ALL ON TABLE "public"."pending_verifications" TO "authenticated";
GRANT ALL ON TABLE "public"."pending_verifications" TO "service_role";



GRANT ALL ON TABLE "public"."refresh_tokens" TO "anon";
GRANT ALL ON TABLE "public"."refresh_tokens" TO "authenticated";
GRANT ALL ON TABLE "public"."refresh_tokens" TO "service_role";



GRANT ALL ON TABLE "public"."user_sessions" TO "anon";
GRANT ALL ON TABLE "public"."user_sessions" TO "authenticated";
GRANT ALL ON TABLE "public"."user_sessions" TO "service_role";



GRANT ALL ON TABLE "public"."user_active_sessions" TO "anon";
GRANT ALL ON TABLE "public"."user_active_sessions" TO "authenticated";
GRANT ALL ON TABLE "public"."user_active_sessions" TO "service_role";



GRANT ALL ON TABLE "public"."user_fcm_tokens" TO "anon";
GRANT ALL ON TABLE "public"."user_fcm_tokens" TO "authenticated";
GRANT ALL ON TABLE "public"."user_fcm_tokens" TO "service_role";



GRANT ALL ON TABLE "public"."user_invitations" TO "anon";
GRANT ALL ON TABLE "public"."user_invitations" TO "authenticated";
GRANT ALL ON TABLE "public"."user_invitations" TO "service_role";



GRANT ALL ON TABLE "public"."user_statistics" TO "anon";
GRANT ALL ON TABLE "public"."user_statistics" TO "authenticated";
GRANT ALL ON TABLE "public"."user_statistics" TO "service_role";



GRANT ALL ON TABLE "public"."user_work_assignments" TO "anon";
GRANT ALL ON TABLE "public"."user_work_assignments" TO "authenticated";
GRANT ALL ON TABLE "public"."user_work_assignments" TO "service_role";



GRANT ALL ON TABLE "public"."verification_requests" TO "anon";
GRANT ALL ON TABLE "public"."verification_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."verification_requests" TO "service_role";



GRANT ALL ON TABLE "public"."vibhags" TO "anon";
GRANT ALL ON TABLE "public"."vibhags" TO "authenticated";
GRANT ALL ON TABLE "public"."vibhags" TO "service_role";



GRANT ALL ON TABLE "public"."vibhag_details_view" TO "anon";
GRANT ALL ON TABLE "public"."vibhag_details_view" TO "authenticated";
GRANT ALL ON TABLE "public"."vibhag_details_view" TO "service_role";



GRANT ALL ON TABLE "public"."vibhags_compat" TO "anon";
GRANT ALL ON TABLE "public"."vibhags_compat" TO "authenticated";
GRANT ALL ON TABLE "public"."vibhags_compat" TO "service_role";



GRANT ALL ON TABLE "public"."vibhags_unified" TO "anon";
GRANT ALL ON TABLE "public"."vibhags_unified" TO "authenticated";
GRANT ALL ON TABLE "public"."vibhags_unified" TO "service_role";



GRANT ALL ON TABLE "public"."work_locations" TO "anon";
GRANT ALL ON TABLE "public"."work_locations" TO "authenticated";
GRANT ALL ON TABLE "public"."work_locations" TO "service_role";



ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";







