-- Prod's schema when migrations were introduced (docs/adr/0004). No rows.

-- A fresh local stack grants these by default. Without the revokes it would
-- allow more than prod does, and the RLS tests would prove nothing.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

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


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE SCHEMA IF NOT EXISTS "private";


ALTER SCHEMA "private" OWNER TO "postgres";


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pg_trgm" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "private"."can_edit_image"("object_name" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
  select auth.uid() is not null and (
    -- Own avatar: named by auth id during onboarding, by profile id afterwards
    object_name = 'avatars/' || auth.uid() || '.webp'
    or exists (
      select 1 from public.profile p
      where p.uuid = auth.uid()
        and object_name = 'avatars/' || p.id || '.webp'
    )
    -- Image of a Tribe the caller is SuperAdmin of
    or exists (
      select 1
      from public.profile_group pg
      join public.profile p on p.id = pg.profile_id
      where p.uuid = auth.uid()
        and pg.role_id = 1
        and object_name = 'groups/' || pg.group_id || '.webp'
    )
    -- A new Tribe's image is uploaded before the Tribe is saved
    or (
      object_name ~ '^groups/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.webp$'
      and not exists (
        select 1 from public."group" g
        where object_name = 'groups/' || g.id || '.webp'
      )
    )
  );
$_$;


ALTER FUNCTION "private"."can_edit_image"("object_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."approve_join_request"("p_req_id" bigint, "p_group_id" "uuid", "p_decision" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  updated_group_id uuid;
  updated_profile_id bigint;
BEGIN
  -- This runs with its owner's rights and can be called straight from the API,
  -- so it must check the caller itself. Role 1 is SuperAdmin.
  IF NOT EXISTS (
    SELECT 1
    FROM profile_group pg
    JOIN profile p ON p.id = pg.profile_id
    WHERE p.uuid = auth.uid()
      AND pg.group_id = p_group_id
      AND pg.role_id = 1
  ) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;

  IF p_decision IS NULL OR p_decision NOT IN ('accept', 'reject') THEN
    RAISE EXCEPTION 'Invalid decision' USING ERRCODE = '22023';
  END IF;

  UPDATE group_join_requests
  SET status = p_decision
  WHERE profile_id = p_req_id
    AND group_id = p_group_id
    AND status = 'pending'
  RETURNING group_id, profile_id INTO updated_group_id, updated_profile_id;

  IF updated_group_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE notifications
  SET is_read = true
  WHERE (data->>'group_id')::uuid = updated_group_id
    AND (data->>'requester_id')::bigint = updated_profile_id
    AND is_read = false;

  IF p_decision = 'accept' THEN
    INSERT INTO profile_group (group_id, profile_id, role_id)
    VALUES (updated_group_id, updated_profile_id, 3)
    ON CONFLICT (group_id, profile_id) DO NOTHING;
  END IF;

  RETURN true;
END;
$$;


ALTER FUNCTION "public"."approve_join_request"("p_req_id" bigint, "p_group_id" "uuid", "p_decision" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."insert_daily_player_stats"() RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$BEGIN
INSERT INTO hist_daily_player_stats (
  profile_id,
  group_id,
  sessions_played,
  score,
  win_rate,
  snapshot_date,
  year,
  month,
  day
)
SELECT
  profile_id,
  group_id,
  sessions_played,
  ROUND((rolling_score / sessions_played)::numeric, 2) AS score,
  ROUND(sessions_won / sessions_played::numeric * 100, 2) AS win_rate,
  NOW() AS snapshot_date,
  EXTRACT(YEAR FROM NOW()) AS year,
  EXTRACT(MONTH FROM NOW()) AS month,
  EXTRACT(DAY FROM NOW()) AS day
FROM
  rolling_player_stats
WHERE
  sessions_played > 3;
END;$$;


ALTER FUNCTION "public"."insert_daily_player_stats"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."insert_monthly_player_stats"() RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$BEGIN
INSERT INTO hist_monthly_player_stats (
  profile_id,
  group_id,
  sessions_played,
  score,
  win_rate,
  snapshot_date,
  year,
  month,
  day
)
SELECT
  profile_id,
  group_id,
  sessions_played,
  ROUND((rolling_score / sessions_played)::numeric, 2) AS score,
  ROUND(sessions_won / sessions_played::numeric * 100, 2) AS win_rate,
  NOW() AS snapshot_date,
  EXTRACT(YEAR FROM NOW()) AS year,
  EXTRACT(MONTH FROM NOW()) AS month,
  EXTRACT(DAY FROM NOW()) AS day
FROM
  rolling_player_stats
WHERE
  sessions_played > 3;
END;$$;


ALTER FUNCTION "public"."insert_monthly_player_stats"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_superadmins_of_request"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$BEGIN
  DECLARE
    _request_id UUID := new.id;
    _group_id UUID := new.group_id;
    _requester_profile_id INT := new.profile_id;
  BEGIN
    INSERT INTO notifications (profile_id, type, data)
    SELECT pg.profile_id, 'join_request', json_build_object(
      'request_id', _request_id,
      'group_name', g.name,
      'group_id', _group_id,
      'requester_id', _requester_profile_id,
      'requester', json_build_object(
        'first_name', p.first_name,
        'last_name', p.last_name,
        'username', p.username,
        'image', p.image
      )
    )
    FROM profile_group pg
    INNER JOIN "group" g ON g.id = _group_id
    INNER JOIN profile p ON p.id = _requester_profile_id
    WHERE pg.group_id = new.group_id AND pg.role_id = 1;

    RETURN new;
  END;
END;$$;


ALTER FUNCTION "public"."notify_superadmins_of_request"() OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."comp_game_log" (
    "id" bigint NOT NULL,
    "session_id" character varying NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "date_played" "date" NOT NULL,
    "game_id" integer NOT NULL,
    "game_title" "text" NOT NULL,
    "game_weight" numeric NOT NULL,
    "game_length" integer NOT NULL,
    "num_players" smallint NOT NULL,
    "profile_id" bigint NOT NULL,
    "group_id" "uuid" NOT NULL,
    "is_vp" boolean NOT NULL,
    "victory_points" integer,
    "is_winner" boolean,
    "position" smallint,
    "win_contrib" smallint,
    "score" real,
    "high_score" boolean,
    "quarter" smallint NOT NULL,
    "month" smallint NOT NULL,
    "year" smallint NOT NULL,
    "is_tie" boolean,
    "is_first_play" boolean DEFAULT false NOT NULL,
    "rating" smallint,
    "created_by" bigint,
    "coop" boolean DEFAULT false,
    "team_id" smallint,
    "session_description" "text",
    "elo_before" numeric,
    "elo_after" numeric,
    "elo_sessions_before" smallint,
    CONSTRAINT "comp_game_log_rating_check" CHECK ((("rating" >= 0) AND ("rating" <= 5)))
);


ALTER TABLE "public"."comp_game_log" OWNER TO "postgres";


COMMENT ON TABLE "public"."comp_game_log" IS 'Game session entries for competitive games';



COMMENT ON COLUMN "public"."comp_game_log"."rating" IS 'Score 1-5 (1 worse, 5 best) for how users found the session';



COMMENT ON COLUMN "public"."comp_game_log"."created_by" IS 'Profile ID of the user that created the entry';



COMMENT ON COLUMN "public"."comp_game_log"."coop" IS 'Boolean if the game played was a cooperative game';



COMMENT ON COLUMN "public"."comp_game_log"."team_id" IS 'Smallint to represent the team player was a part of. NULL if not in team mode.';



COMMENT ON COLUMN "public"."comp_game_log"."session_description" IS 'Field to record cooperative game session details';



COMMENT ON COLUMN "public"."comp_game_log"."elo_before" IS 'Players ELO before attending the session';



COMMENT ON COLUMN "public"."comp_game_log"."elo_after" IS 'Player ELO after completing the session';



COMMENT ON COLUMN "public"."comp_game_log"."elo_sessions_before" IS 'Number of sessions before an ELO is show';



ALTER TABLE "public"."comp_game_log" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."comp_game_log_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."feedback" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "profile_id" bigint NOT NULL,
    "feedback" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."feedback" OWNER TO "postgres";


COMMENT ON TABLE "public"."feedback" IS 'Collection of feedback shared by users';



CREATE TABLE IF NOT EXISTS "public"."game" (
    "id" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "year_published" smallint NOT NULL,
    "description" "text" NOT NULL,
    "rating" real NOT NULL,
    "weight" real NOT NULL,
    "min_players" smallint,
    "max_players" smallint,
    "playing_time" smallint,
    "min_playing_time" smallint,
    "max_playing_time" smallint,
    "min_age" smallint,
    "name" "text" NOT NULL,
    "image_url" "text",
    "rec_players" "text",
    "thumbnail" "text"
);


ALTER TABLE "public"."game" OWNER TO "postgres";


COMMENT ON TABLE "public"."game" IS 'Metadata about board games pulled from BGG';



COMMENT ON COLUMN "public"."game"."thumbnail" IS 'Smaller image for game';



CREATE TABLE IF NOT EXISTS "public"."game_category" (
    "id" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "category" "text" NOT NULL
);


ALTER TABLE "public"."game_category" OWNER TO "postgres";


COMMENT ON TABLE "public"."game_category" IS 'Collection of board game categories taken from BGG';



ALTER TABLE "public"."game_category" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."game_category_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."game_expansion" (
    "id" integer NOT NULL,
    "name" "text" NOT NULL,
    "image_url" "text",
    "thumbnail" "text",
    "year_published" smallint,
    "base_game_id" integer NOT NULL,
    "weight" real,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."game_expansion" OWNER TO "postgres";


COMMENT ON TABLE "public"."game_expansion" IS 'Game expansion details. All entries are tagged to a base game''s id';



CREATE TABLE IF NOT EXISTS "public"."game_family" (
    "id" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "family" "text" NOT NULL,
    "family_renamed" "text"
);


ALTER TABLE "public"."game_family" OWNER TO "postgres";


COMMENT ON TABLE "public"."game_family" IS 'Collection of board game families taken from BGG';



ALTER TABLE "public"."game_family" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."game_family_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



ALTER TABLE "public"."game" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."game_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."game_mechanic" (
    "id" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "mechanic" "text" NOT NULL
);


ALTER TABLE "public"."game_mechanic" OWNER TO "postgres";


COMMENT ON TABLE "public"."game_mechanic" IS 'Collection of board game mechanics taken from BGG';



ALTER TABLE "public"."game_mechanic" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."game_mechanic_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."group" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "name" character varying NOT NULL,
    "description" "text" NOT NULL,
    "date_created" "date" NOT NULL,
    "last_updated" "date" NOT NULL,
    "games_played" integer DEFAULT 0 NOT NULL,
    "image" "text" NOT NULL,
    "created_by" bigint NOT NULL,
    "is_public" boolean DEFAULT true NOT NULL
);


ALTER TABLE "public"."group" OWNER TO "postgres";


COMMENT ON TABLE "public"."group" IS 'Gaming group information';



COMMENT ON COLUMN "public"."group"."created_by" IS 'Profile ID of user who created the tribe';



COMMENT ON COLUMN "public"."group"."is_public" IS 'Boolean to indicate if tribes details should be public';



CREATE TABLE IF NOT EXISTS "public"."group_invites" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "created_by" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."group_invites" OWNER TO "postgres";


COMMENT ON TABLE "public"."group_invites" IS 'Stores unique links and codes for group invites';



CREATE TABLE IF NOT EXISTS "public"."group_join_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "group_id" "uuid" NOT NULL,
    "profile_id" bigint NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."group_join_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."group_join_requests" IS 'Stores the users who have requested to join';



CREATE TABLE IF NOT EXISTS "public"."hist_daily_player_stats" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "profile_id" bigint NOT NULL,
    "group_id" "uuid" NOT NULL,
    "sessions_played" bigint NOT NULL,
    "score" real NOT NULL,
    "snapshot_date" "date" NOT NULL,
    "year" smallint NOT NULL,
    "month" smallint NOT NULL,
    "day" smallint NOT NULL,
    "win_rate" real DEFAULT '0'::real NOT NULL
);


ALTER TABLE "public"."hist_daily_player_stats" OWNER TO "postgres";


COMMENT ON TABLE "public"."hist_daily_player_stats" IS 'Daily historical player stats taken from rolling stats';



COMMENT ON COLUMN "public"."hist_daily_player_stats"."win_rate" IS 'Generic win rate (number of wins / number of sessions played)';



CREATE TABLE IF NOT EXISTS "public"."hist_monthly_player_stats" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "profile_id" bigint NOT NULL,
    "group_id" "uuid" NOT NULL,
    "sessions_played" bigint NOT NULL,
    "score" real NOT NULL,
    "snapshot_date" "date" NOT NULL,
    "year" smallint NOT NULL,
    "month" smallint NOT NULL,
    "day" smallint NOT NULL,
    "win_rate" real DEFAULT '0'::real NOT NULL
);


ALTER TABLE "public"."hist_monthly_player_stats" OWNER TO "postgres";


COMMENT ON TABLE "public"."hist_monthly_player_stats" IS 'Monthly historical player stats taken from rolling stats';



COMMENT ON COLUMN "public"."hist_monthly_player_stats"."win_rate" IS 'Generic win rate (number of wins / number of sessions played)';



ALTER TABLE "public"."hist_monthly_player_stats" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."hist_daily_player_stats_duplicate_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



ALTER TABLE "public"."hist_daily_player_stats" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."hist_daily_player_stats_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."junc_game_category" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "game_id" integer NOT NULL,
    "category_id" integer NOT NULL
);


ALTER TABLE "public"."junc_game_category" OWNER TO "postgres";


COMMENT ON TABLE "public"."junc_game_category" IS 'Junction table connecting board games to their categories';



ALTER TABLE "public"."junc_game_category" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."junc_game_category_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."junc_game_family" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "game_id" integer NOT NULL,
    "family_id" integer NOT NULL
);


ALTER TABLE "public"."junc_game_family" OWNER TO "postgres";


COMMENT ON TABLE "public"."junc_game_family" IS 'Junction table connecting board games to their families';



ALTER TABLE "public"."junc_game_family" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."junc_game_family_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."junc_game_mechanic" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "game_id" integer NOT NULL,
    "mechanic_id" integer NOT NULL
);


ALTER TABLE "public"."junc_game_mechanic" OWNER TO "postgres";


COMMENT ON TABLE "public"."junc_game_mechanic" IS 'Junction table connecting board games to their mechanics';



ALTER TABLE "public"."junc_game_mechanic" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."junc_game_mechanic_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."junc_session_expansion" (
    "id" bigint NOT NULL,
    "session_id" character varying NOT NULL,
    "expansion_id" integer,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."junc_session_expansion" OWNER TO "postgres";


COMMENT ON TABLE "public"."junc_session_expansion" IS 'Junction table to connect selected expansions in sessions to game expansions';



ALTER TABLE "public"."junc_session_expansion" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."junc_session_expansion_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "profile_id" bigint NOT NULL,
    "type" "text" NOT NULL,
    "data" "jsonb",
    "is_read" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


COMMENT ON TABLE "public"."notifications" IS 'Stores the alerts for SuperAdmins';



CREATE TABLE IF NOT EXISTS "public"."player_game_elo" (
    "id" bigint NOT NULL,
    "profile_id" bigint NOT NULL,
    "game_id" integer NOT NULL,
    "elo" numeric NOT NULL,
    "sessions_played" bigint NOT NULL,
    "updated_at" timestamp without time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."player_game_elo" OWNER TO "postgres";


COMMENT ON TABLE "public"."player_game_elo" IS 'Player''s game to ELO mapping';



ALTER TABLE "public"."player_game_elo" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."player_game_elo_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."profile" (
    "id" bigint NOT NULL,
    "first_name" character varying NOT NULL,
    "last_name" character varying NOT NULL,
    "email" "text",
    "username" character varying NOT NULL,
    "description" "text" NOT NULL,
    "gender" character varying NOT NULL,
    "image" "text" NOT NULL,
    "uuid" "uuid",
    "is_anonymous" boolean DEFAULT false,
    "claim_code" "text",
    "claim_requested_by" bigint,
    "claim_requested_at" timestamp with time zone,
    "onboarding_step" smallint DEFAULT '0'::smallint,
    "onboarding_completed_at" timestamp with time zone,
    "onboarding_draft" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "favourite_games" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "connected_accounts" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "showcase_slots" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "is_public" boolean DEFAULT true NOT NULL
);


ALTER TABLE "public"."profile" OWNER TO "postgres";


COMMENT ON TABLE "public"."profile" IS 'Contains user profile information';



COMMENT ON COLUMN "public"."profile"."is_anonymous" IS 'Boolean value if the user is an anonymous user';



COMMENT ON COLUMN "public"."profile"."claim_code" IS 'Random string for anonymous users to claim their profiles';



COMMENT ON COLUMN "public"."profile"."claim_requested_by" IS 'profile_id of the user that is requesting to claim the anonymous user';



COMMENT ON COLUMN "public"."profile"."claim_requested_at" IS 'Time when the anonymous user claim request was made';



COMMENT ON COLUMN "public"."profile"."onboarding_step" IS 'New users current onboarding step. 6 if user has completed their signup';



COMMENT ON COLUMN "public"."profile"."onboarding_completed_at" IS 'Timestamp of when the onboarding process was completed at';



COMMENT ON COLUMN "public"."profile"."onboarding_draft" IS 'Stored content of the onboarding process. Saves the user''s progress if they navigate away during onboarding';



COMMENT ON COLUMN "public"."profile"."favourite_games" IS 'A list of 5 of the users favourite game';



COMMENT ON COLUMN "public"."profile"."connected_accounts" IS 'External accounts connected to the current user';



COMMENT ON COLUMN "public"."profile"."showcase_slots" IS 'Selected custom stats for user''s profile cards on Dashboard';



COMMENT ON COLUMN "public"."profile"."is_public" IS 'Boolean to indicate if players profile should be public';



CREATE TABLE IF NOT EXISTS "public"."profile_group" (
    "id" bigint NOT NULL,
    "profile_id" bigint NOT NULL,
    "group_id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "role_id" smallint NOT NULL,
    "created_at" timestamp without time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."profile_group" OWNER TO "postgres";


COMMENT ON TABLE "public"."profile_group" IS 'Junction table for users and groups';



ALTER TABLE "public"."profile_group" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."profile_group_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



ALTER TABLE "public"."profile" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."profile_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."role" (
    "id" smallint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "role_name" character varying NOT NULL,
    "description" "text" NOT NULL
);


ALTER TABLE "public"."role" OWNER TO "postgres";


COMMENT ON TABLE "public"."role" IS 'Contains a list of possible roles for group management';



ALTER TABLE "public"."role" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."role_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



CREATE TABLE IF NOT EXISTS "public"."rolling_player_stats" (
    "id" bigint NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "profile_id" bigint NOT NULL,
    "sessions_played" bigint DEFAULT '1'::bigint NOT NULL,
    "rolling_score" real DEFAULT '0'::real NOT NULL,
    "latest_session" "date" NOT NULL,
    "group_id" "uuid" NOT NULL,
    "sessions_won" bigint DEFAULT '0'::bigint NOT NULL,
    "unrated_sessions_played" bigint DEFAULT '0'::bigint NOT NULL,
    "unrated_sessions_won" bigint DEFAULT '0'::bigint NOT NULL
);


ALTER TABLE "public"."rolling_player_stats" OWNER TO "postgres";


COMMENT ON TABLE "public"."rolling_player_stats" IS 'Rolling statistics for player performance';



COMMENT ON COLUMN "public"."rolling_player_stats"."sessions_won" IS 'Number of sessions the player has won in the tribe';



COMMENT ON COLUMN "public"."rolling_player_stats"."unrated_sessions_played" IS 'Number of unrated sessions played by a user in a tribe';



COMMENT ON COLUMN "public"."rolling_player_stats"."unrated_sessions_won" IS 'Number of unrated sessions won by a user in a tribe';



ALTER TABLE "public"."rolling_player_stats" ALTER COLUMN "id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME "public"."rolling_player_stats_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



ALTER TABLE ONLY "public"."comp_game_log"
    ADD CONSTRAINT "comp_game_log_id_key" UNIQUE ("id");



ALTER TABLE ONLY "public"."comp_game_log"
    ADD CONSTRAINT "comp_game_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feedback"
    ADD CONSTRAINT "feedback_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_category"
    ADD CONSTRAINT "game_category_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_expansion"
    ADD CONSTRAINT "game_expansion_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_family"
    ADD CONSTRAINT "game_family_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game_mechanic"
    ADD CONSTRAINT "game_mechanic_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."game"
    ADD CONSTRAINT "game_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."group_invites"
    ADD CONSTRAINT "group_invites_code_key" UNIQUE ("code");



ALTER TABLE ONLY "public"."group_invites"
    ADD CONSTRAINT "group_invites_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."group_join_requests"
    ADD CONSTRAINT "group_join_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."group"
    ADD CONSTRAINT "group_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."group"
    ADD CONSTRAINT "group_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."hist_monthly_player_stats"
    ADD CONSTRAINT "hist_daily_player_stats_duplicate_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."hist_daily_player_stats"
    ADD CONSTRAINT "hist_daily_player_stats_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."junc_game_category"
    ADD CONSTRAINT "junc_game_category_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."junc_game_family"
    ADD CONSTRAINT "junc_game_family_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."junc_game_mechanic"
    ADD CONSTRAINT "junc_game_mechanic_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."junc_session_expansion"
    ADD CONSTRAINT "junc_session_expansion_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."player_game_elo"
    ADD CONSTRAINT "player_game_elo_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profile"
    ADD CONSTRAINT "profile_claim_code_key" UNIQUE ("claim_code");



ALTER TABLE ONLY "public"."profile_group"
    ADD CONSTRAINT "profile_group_pkey" PRIMARY KEY ("profile_id", "group_id");



ALTER TABLE ONLY "public"."profile"
    ADD CONSTRAINT "profile_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profile"
    ADD CONSTRAINT "profile_username_key" UNIQUE ("username");



ALTER TABLE ONLY "public"."role"
    ADD CONSTRAINT "role_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rolling_player_stats"
    ADD CONSTRAINT "rolling_player_stats_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rolling_player_stats"
    ADD CONSTRAINT "rolling_player_stats_profile_group_idx" UNIQUE ("profile_id", "group_id");



CREATE INDEX "comp_game_log_game_date_idx" ON "public"."comp_game_log" USING "btree" ("game_id", "date_played");



CREATE INDEX "comp_game_log_profile_date_idx" ON "public"."comp_game_log" USING "btree" ("profile_id", "date_played" DESC);



CREATE INDEX "comp_game_log_session_idx" ON "public"."comp_game_log" USING "btree" ("session_id");



CREATE INDEX "game_name_trgm" ON "public"."game" USING "gin" ("name" "extensions"."gin_trgm_ops");



CREATE INDEX "group_name_trgm" ON "public"."group" USING "gin" ("name" "extensions"."gin_trgm_ops");



CREATE INDEX "group_name_trgm_idx" ON "public"."group" USING "gin" ("name" "extensions"."gin_trgm_ops");



CREATE UNIQUE INDEX "player_game_elo_profile_game_idx" ON "public"."player_game_elo" USING "btree" ("profile_id", "game_id");



CREATE INDEX "profile_first_name_trgm" ON "public"."profile" USING "gin" ("first_name" "extensions"."gin_trgm_ops");



CREATE INDEX "profile_full_name_trgm" ON "public"."profile" USING "gin" ((((("first_name")::"text" || ' '::"text") || ("last_name")::"text")) "extensions"."gin_trgm_ops");



CREATE INDEX "profile_last_name_trgm" ON "public"."profile" USING "gin" ("last_name" "extensions"."gin_trgm_ops");



CREATE INDEX "profile_username_trgm" ON "public"."profile" USING "gin" ("username" "extensions"."gin_trgm_ops");



CREATE UNIQUE INDEX "profile_uuid_key" ON "public"."profile" USING "btree" ("uuid") WHERE ("uuid" IS NOT NULL);



CREATE OR REPLACE TRIGGER "on_new_join_request" AFTER INSERT ON "public"."group_join_requests" FOR EACH ROW EXECUTE FUNCTION "public"."notify_superadmins_of_request"();



ALTER TABLE ONLY "public"."comp_game_log"
    ADD CONSTRAINT "comp_game_log_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profile"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."comp_game_log"
    ADD CONSTRAINT "comp_game_log_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."comp_game_log"
    ADD CONSTRAINT "comp_game_log_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."feedback"
    ADD CONSTRAINT "feedback_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."game_expansion"
    ADD CONSTRAINT "game_expansion_base_game_id_fkey" FOREIGN KEY ("base_game_id") REFERENCES "public"."game"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group"
    ADD CONSTRAINT "group_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profile"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."group_invites"
    ADD CONSTRAINT "group_invites_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group_invites"
    ADD CONSTRAINT "group_invites_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group_join_requests"
    ADD CONSTRAINT "group_join_requests_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."group_join_requests"
    ADD CONSTRAINT "group_join_requests_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."hist_monthly_player_stats"
    ADD CONSTRAINT "hist_daily_player_stats_duplicate_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."hist_monthly_player_stats"
    ADD CONSTRAINT "hist_daily_player_stats_duplicate_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."hist_daily_player_stats"
    ADD CONSTRAINT "hist_daily_player_stats_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."hist_daily_player_stats"
    ADD CONSTRAINT "hist_daily_player_stats_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."junc_game_category"
    ADD CONSTRAINT "junc_game_category_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "public"."game_category"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."junc_game_category"
    ADD CONSTRAINT "junc_game_category_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."junc_game_family"
    ADD CONSTRAINT "junc_game_family_family_id_fkey" FOREIGN KEY ("family_id") REFERENCES "public"."game_family"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."junc_game_family"
    ADD CONSTRAINT "junc_game_family_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."junc_game_mechanic"
    ADD CONSTRAINT "junc_game_mechanic_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."junc_game_mechanic"
    ADD CONSTRAINT "junc_game_mechanic_mechanic_id_fkey" FOREIGN KEY ("mechanic_id") REFERENCES "public"."game_mechanic"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."junc_session_expansion"
    ADD CONSTRAINT "junc_session_expansion_expansion_id_fkey" FOREIGN KEY ("expansion_id") REFERENCES "public"."game_expansion"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."player_game_elo"
    ADD CONSTRAINT "player_game_elo_game_id_fkey" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."player_game_elo"
    ADD CONSTRAINT "player_game_elo_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profile"
    ADD CONSTRAINT "profile_claim_requested_by_fkey" FOREIGN KEY ("claim_requested_by") REFERENCES "public"."profile"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."profile_group"
    ADD CONSTRAINT "profile_group_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profile_group"
    ADD CONSTRAINT "profile_group_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profile_group"
    ADD CONSTRAINT "profile_group_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "public"."role"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."profile"
    ADD CONSTRAINT "profile_uuid_fkey" FOREIGN KEY ("uuid") REFERENCES "auth"."users"("id") ON UPDATE CASCADE ON DELETE CASCADE;



ALTER TABLE ONLY "public"."rolling_player_stats"
    ADD CONSTRAINT "rolling_player_stats_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON UPDATE CASCADE;



ALTER TABLE ONLY "public"."rolling_player_stats"
    ADD CONSTRAINT "rolling_player_stats_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON UPDATE CASCADE ON DELETE CASCADE;



CREATE POLICY "Users can read their own notifications" ON "public"."notifications" FOR SELECT TO "authenticated" USING (("profile_id" IN ( SELECT "profile"."id"
   FROM "public"."profile"
  WHERE ("profile"."uuid" = ( SELECT "auth"."uid"() AS "uid")))));



CREATE POLICY "Users can read their own profile" ON "public"."profile" FOR SELECT TO "authenticated" USING (("uuid" = ( SELECT "auth"."uid"() AS "uid")));



ALTER TABLE "public"."comp_game_log" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feedback" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_category" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_expansion" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_family" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."game_mechanic" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."group" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."group_invites" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."group_join_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."hist_daily_player_stats" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."hist_monthly_player_stats" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."junc_game_category" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."junc_game_family" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."junc_game_mechanic" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."junc_session_expansion" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."player_game_elo" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profile" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profile_group" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."role" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rolling_player_stats" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."group_join_requests";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."notifications";






GRANT USAGE ON SCHEMA "private" TO "authenticated";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";








































































































































































































































































REVOKE ALL ON FUNCTION "private"."can_edit_image"("object_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "private"."can_edit_image"("object_name" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."approve_join_request"("p_req_id" bigint, "p_group_id" "uuid", "p_decision" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."approve_join_request"("p_req_id" bigint, "p_group_id" "uuid", "p_decision" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."approve_join_request"("p_req_id" bigint, "p_group_id" "uuid", "p_decision" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."insert_daily_player_stats"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."insert_daily_player_stats"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."insert_monthly_player_stats"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."insert_monthly_player_stats"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_superadmins_of_request"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_superadmins_of_request"() TO "service_role";
























GRANT ALL ON TABLE "public"."comp_game_log" TO "service_role";



GRANT ALL ON SEQUENCE "public"."comp_game_log_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."feedback" TO "service_role";



GRANT ALL ON TABLE "public"."game" TO "service_role";



GRANT ALL ON TABLE "public"."game_category" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_category_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."game_expansion" TO "service_role";



GRANT ALL ON TABLE "public"."game_family" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_family_id_seq" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."game_mechanic" TO "service_role";



GRANT ALL ON SEQUENCE "public"."game_mechanic_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."group" TO "service_role";



GRANT ALL ON TABLE "public"."group_invites" TO "service_role";



GRANT ALL ON TABLE "public"."group_join_requests" TO "service_role";



GRANT ALL ON TABLE "public"."hist_daily_player_stats" TO "service_role";



GRANT ALL ON TABLE "public"."hist_monthly_player_stats" TO "service_role";



GRANT ALL ON SEQUENCE "public"."hist_daily_player_stats_duplicate_id_seq" TO "service_role";



GRANT ALL ON SEQUENCE "public"."hist_daily_player_stats_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."junc_game_category" TO "service_role";



GRANT ALL ON SEQUENCE "public"."junc_game_category_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."junc_game_family" TO "service_role";



GRANT ALL ON SEQUENCE "public"."junc_game_family_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."junc_game_mechanic" TO "service_role";



GRANT ALL ON SEQUENCE "public"."junc_game_mechanic_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."junc_session_expansion" TO "service_role";



GRANT ALL ON SEQUENCE "public"."junc_session_expansion_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "service_role";
GRANT SELECT ON TABLE "public"."notifications" TO "authenticated";



GRANT ALL ON TABLE "public"."player_game_elo" TO "service_role";



GRANT ALL ON SEQUENCE "public"."player_game_elo_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."profile" TO "service_role";
GRANT SELECT ON TABLE "public"."profile" TO "authenticated";



GRANT ALL ON TABLE "public"."profile_group" TO "service_role";



GRANT ALL ON SEQUENCE "public"."profile_group_id_seq" TO "service_role";



GRANT ALL ON SEQUENCE "public"."profile_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."role" TO "service_role";



GRANT ALL ON SEQUENCE "public"."role_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."rolling_player_stats" TO "service_role";



GRANT ALL ON SEQUENCE "public"."rolling_player_stats_id_seq" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" REVOKE ALL ON FUNCTIONS FROM PUBLIC;

-- The dump empties search_path, which would break everything after it
RESET ALL;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('avatars', 'avatars', 't', NULL, NULL) on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('images', 'images', 't', '2097152', '{image/webp}') on conflict (id) do nothing;
create policy "Users can manage images they own" on storage.objects as PERMISSIVE for ALL to authenticated using (((bucket_id = 'images'::text) AND private.can_edit_image(name))) with check (((bucket_id = 'images'::text) AND private.can_edit_image(name)));
