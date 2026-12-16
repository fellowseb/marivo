SET client_min_messages TO WARNING;

DROP VIEW IF EXISTS user_plays_view;
DROP VIEW IF EXISTS user_pending_invites_view;
DROP TABLE IF EXISTS script_imports;
DROP TYPE IF EXISTS script_import_status_enum;
DROP TABLE IF EXISTS users_in_plays;
DROP TABLE IF EXISTS invites;
DROP TABLE IF EXISTS roles;
DROP TABLE IF EXISTS plays;
DROP TABLE IF EXISTS lines_contents;
DROP TABLE IF EXISTS lines;
DROP TABLE IF EXISTS scripts;
DROP TYPE IF EXISTS invite_status_enum;
DROP TYPE IF EXISTS line_type;
DROP TYPE IF EXISTS line_contents_type;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS public_domain_plays;
DROP TABLE IF EXISTS theatrical_genres;
DROP TABLE IF EXISTS theatrical_periods;

CREATE TABLE users (
    id                      integer         PRIMARY KEY
                                            GENERATED ALWAYS AS IDENTITY,
    clerk_id                varchar(32)     UNIQUE
                                            NOT NULL,
    username                varchar(80)     NOT NULL,
    full_name               varchar(80)     NOT NULL,
    primary_email           varchar(100)    NOT NULL,
    profile_picture         varchar(1024),
    theme                   varchar(20)     NOT NULL
                                            DEFAULT 'sable-light',
    language                varchar(10)     NOT NULL
                                            DEFAULT 'auto',
    shortcuts               jsonb           NOT NULL
                                            DEFAULT '{}'::jsonb,
    tts_preferences         jsonb           NOT NULL
                                            DEFAULT '{}'::jsonb
);

CREATE TYPE line_type AS ENUM ('heading', 'freetext', 'chartext');

CREATE TYPE line_contents_type AS ENUM ('saved_version', 'shared_draft', 'draft');

CREATE TABLE scripts (
    id                      integer         PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
    checksum                varchar(32)     NOT NULL, --MD5 hash
    last_modified_date      timestamp(0)    DEFAULT now() NOT NULL,
    lines_order             uuid[]          NOT NULL DEFAULT '{}',
    characters              jsonb
);

CREATE TABLE lines (
    id                      uuid            NOT NULL,
    script_id integer REFERENCES scripts(id) ON DELETE CASCADE NOT NULL,
    type                    line_type       NOT NULL,
    last_modified_date      timestamp(0)    DEFAULT now() NOT NULL,
    PRIMARY KEY (id, script_id)
);
 
CREATE TABLE lines_contents (
    id                      uuid            NOT NULL,
    script_id               integer         REFERENCES scripts ON DELETE CASCADE NOT NULL,
    type                    line_contents_type NOT NULL,
    line_id                 uuid            NOT NULL,
    line_type               line_type       NOT NULL,
    deleted                 boolean         DEFAULT false NOT NULL,
    characters              uuid[]          ,
    heading_level           integer         ,
    text                    text            NOT NULL,
    last_modified_date      timestamp(0)    DEFAULT now() NOT NULL,
    checksum                varchar(32)     NOT NULL, --MD5 hash
    version                 integer         ,
    author_id               integer         REFERENCES users(id) ON DELETE SET NULL,
    PRIMARY KEY (id, script_id),
    FOREIGN KEY (line_id, script_id) REFERENCES lines(id, script_id)
);

-- Inline script annotations (#310): attached to a line of a play's script,
-- either to the whole line (start_char/end_char NULL) or to a word range
-- (char offsets into the line's saved text). Read/write gated by the
-- annotationsRead / annotationsWrite play-scoped permissions.
CREATE TABLE script_annotations (
    id                      uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    script_id               integer         REFERENCES scripts(id) ON DELETE CASCADE NOT NULL,
    line_id                 uuid            NOT NULL,
    start_char              integer         , -- NULL = whole line
    end_char                integer         ,
    text                    varchar(4000)   NOT NULL,
    author_id               integer         REFERENCES users(id) ON DELETE SET NULL NOT NULL,
    created_date            timestamp(0)    NOT NULL DEFAULT now(),
    FOREIGN KEY (line_id, script_id) REFERENCES lines(id, script_id)
);

CREATE INDEX script_annotations_line_idx ON script_annotations (line_id, script_id);

CREATE TABLE theatrical_genres (
    key                      varchar(50)    PRIMARY KEY
                                            NOT NULL
                                            UNIQUE
);

CREATE TABLE theatrical_periods (
    key                      varchar(50)    PRIMARY KEY
                                            NOT NULL
                                            UNIQUE
);

CREATE TABLE public_domain_plays (
    id                      integer         PRIMARY KEY
                                            GENERATED ALWAYS AS IDENTITY,
    uri                     varchar(36)     NOT NULL
                                            UNIQUE,
    title                   varchar(100)    NOT NULL,
    author                  varchar(64)     NOT NULL,
    lang                    varchar(2)      NOT NULL,
    number_of_roles         integer         ,
    number_of_male_roles    integer         ,
    number_of_female_roles  integer         ,
    genre                   varchar(50)     REFERENCES theatrical_genres(key),
    period                  varchar(50)     REFERENCES theatrical_periods(key),
    synopsis                text            ,
    archived                boolean         NOT NULL DEFAULT false,
    script_id               integer         REFERENCES scripts(id) NOT NULL
);

CREATE TABLE collection_bookmarks (
    user_id                 integer         REFERENCES users(id) ON DELETE CASCADE NOT NULL,
    play_uri                varchar(36)     REFERENCES public_domain_plays(uri) ON DELETE CASCADE NOT NULL,
    created_date            timestamp(0)    NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, play_uri)
);

CREATE TABLE plays (
    id                      integer         PRIMARY KEY
                                            GENERATED ALWAYS AS IDENTITY,
    uri                     varchar(36)     NOT NULL
                                            UNIQUE,
    title                   varchar(100)    NOT NULL,
    created_date            timestamp(0)    NOT NULL 
                                            DEFAULT now(),
    creator_id              integer         REFERENCES users(id) ON DELETE SET NULL,
    owner_id                integer         NOT NULL
                                            REFERENCES users(id),
    last_modified_date      timestamp(0)    NOT NULL 
                                            DEFAULT now(), -- init with created_date
    public_domain_play_src  integer         REFERENCES public_domain_plays(id)
                                            ON DELETE SET NULL,
    external_synced_src     varchar(2048)   ,
    script_id               integer         REFERENCES scripts(id) NOT NULL,
    tts_voice               varchar(64)     NOT NULL
                                            DEFAULT 'default'
);

CREATE TABLE roles (
    id                      integer         PRIMARY KEY
                                            GENERATED ALWAYS AS IDENTITY,
    name                    varchar(32)     NOT NULL,
    play_id                 integer         NOT NULL
                                            REFERENCES plays(id)
                                            ON DELETE CASCADE,
    permissions             jsonb
);

CREATE TYPE invite_status_enum AS ENUM ('pending', 'rejected', 'accepted', 'error');

CREATE TABLE invites (
    uri                     varchar(36)           NOT NULL
                                                  UNIQUE,
    invited_email           varchar(100)          ,
    invited_user_id         integer               REFERENCES users(id)
                                                  ON DELETE CASCADE,
    play_id                 integer               NOT NULL 
                                                  REFERENCES plays(id)
                                                  ON DELETE CASCADE,
    status                  invite_status_enum    NOT NULL,
    sent_date               timestamp(0)          NOT NULL
                                                  DEFAULT now(),
    role_id                 integer               REFERENCES roles(id)
                                                  ON DELETE SET NULL,

    CONSTRAINT one_invite_per_play_per_email UNIQUE (invited_email, invited_user_id, play_id),
    CONSTRAINT invited_email_or_user_id_not_null CHECK (invited_email is NOT NULL OR invited_user_id is NOT NULL)
);

CREATE TABLE users_in_plays (
    user_id                 integer         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    play_id                 integer         NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
    role_id                 integer         REFERENCES roles(id) ON DELETE SET NULL,
    joined_date             timestamp(0)    NOT NULL DEFAULT now(),

    CONSTRAINT one_user_to_play_assoc UNIQUE (user_id, play_id)
);

CREATE TYPE script_import_status_enum AS ENUM (
                                        'uploading_files',
                                        'processing_files',
                                        'reviewing',
                                        'done',
                                        'error'
);

CREATE TABLE script_imports (
    id                      varchar(36)          NOT NULL UNIQUE,
    created_at              timestamptz          NOT NULL DEFAULT now(),
    status                  script_import_status_enum   NOT NULL,
    files                   jsonb                NOT NULL,
    error                   varchar              ,
    progress                smallint             NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    result_script_id        integer              REFERENCES scripts(id) ON DELETE SET NULL,
    result_metadata_title   text              ,
    result_metadata_author  text              ,
    result_metadata_language varchar(2)          ,
    result_metadata_characters jsonb             ,
    result_metadata_number_of_roles         integer       ,
    result_metadata_number_of_male_roles    integer       ,
    result_metadata_number_of_female_roles  integer       ,
    result_metadata_genre   varchar(50)  REFERENCES theatrical_genres(key),
    result_metadata_period  varchar(50)  REFERENCES theatrical_periods(key),
    result_metadata_suggestions  jsonb       ,
    user_id                 integer              NOT NULL REFERENCES users(id) ON DELETE CASCADE
);

CREATE VIEW user_plays_view AS
    (SELECT
        p.id,
        p.title,
        p.uri,
        p.created_date,
        p.last_modified_date,
        p.owner_id AS user_id,
        o.username AS owner_username,
        o.full_name AS owner_full_name,
        'owner' AS user_role,
        NULL AS role_id
    FROM plays p
        JOIN users o ON o.id = p.owner_id)
    UNION
    (SELECT
        p.id,
        p.title,
        p.uri,
        p.created_date,
        p.last_modified_date,
        up.user_id,
        o.username AS owner_username,
        o.full_name AS owner_full_name,
        'participant' AS user_role,
        up.role_id AS role_id
    FROM users_in_plays up
        JOIN plays p ON p.id = up.play_id
        JOIN users o ON o.id = p.owner_id
    ORDER BY created_date DESC);

CREATE VIEW user_pending_invites_view AS (
 SELECT i.sent_date, i.uri, i.invited_user_id, o.username as owner_username, o.full_name as owner_full_name, p.title
 FROM invites i
   JOIN plays p ON i.play_id = p.id
   JOIN users o ON p.owner_id = o.id
 WHERE i.status = 'pending' AND i.invited_user_id IS NOT null
 ORDER BY i.sent_date DESC
);

-- Blocking feature (#208): persisted stage plans per play + timeline cues.
-- state jsonb holds the floor plan (see agreed model on issue #208):
-- integer millimeters, schemaVersion, plan + elements + groups.
CREATE TABLE stage_plans (
    id                      integer         PRIMARY KEY
                                            GENERATED ALWAYS AS IDENTITY,
    play_id                 integer         NOT NULL
                                            REFERENCES plays(id) ON DELETE CASCADE,
    name                    varchar(100)    NOT NULL,
    state                   jsonb           NOT NULL,
    version                 integer         NOT NULL DEFAULT 1,
    description             text            ,
    stage_label             varchar(100)    ,
    is_active               boolean         NOT NULL DEFAULT false,
    last_modified_date      timestamp(0)    NOT NULL DEFAULT now(),
    created_date            timestamp(0)    NOT NULL DEFAULT now(),

    CONSTRAINT one_stage_plan_name_per_play UNIQUE (play_id, name)
);

CREATE INDEX stage_plans_play_id_idx ON stage_plans (play_id);

-- Timeline cues for a stage plan (#211). data jsonb holds the motion model
-- (discriminated union on motion.type, see issue #211).
CREATE TABLE blocking_cues (
    id                      integer         PRIMARY KEY
                                            GENERATED ALWAYS AS IDENTITY,
    stage_plan_id           integer         NOT NULL
                                            REFERENCES stage_plans(id) ON DELETE CASCADE,
    track_id                varchar(64)     NOT NULL,
    element_id              varchar(64)     ,
    group_id                varchar(64)     ,
    kind                    varchar(32)     NOT NULL,
    start_ms                integer         NOT NULL,
    duration_ms             integer         NOT NULL,
    data                    jsonb           NOT NULL DEFAULT '{}'::jsonb,
    editable                boolean         NOT NULL DEFAULT true,
    created_date            timestamp(0)    NOT NULL DEFAULT now(),

    CONSTRAINT cue_target_is_element_or_group
        CHECK ((element_id IS NOT NULL) <> (group_id IS NOT NULL))
);

CREATE INDEX blocking_cues_stage_plan_id_idx ON blocking_cues (stage_plan_id);

-- Blocking stage library (#230): server-side collection of floor-plan
-- templates (built-in generic layouts + real theatres). Maintained through
-- the collection-maintainer capability (Clerk metadata), like the plays
-- collection. Templates are copied on use; rows are never shared with plays.
CREATE TABLE collection_stage_plans (
    id                      integer         PRIMARY KEY
                                            GENERATED ALWAYS AS IDENTITY,
    name                    varchar(200)    NOT NULL,
    state                   jsonb           NOT NULL,
    version                 integer         NOT NULL DEFAULT 1,
    is_generic              boolean         NOT NULL,
    layout_type             varchar(32)     , -- proscenium | thrust | arena | blackbox | traverse (when is_generic)
    theatre_name            varchar(200)    , -- when not generic
    city                    varchar(100)    ,
    country                 varchar(100)    ,
    archived                boolean         NOT NULL DEFAULT false,
    created_by              integer         REFERENCES users(id) ON DELETE SET NULL,
    created_date            timestamp(0)    NOT NULL DEFAULT now(),
    last_modified_date      timestamp(0)    NOT NULL DEFAULT now()
);

CREATE INDEX collection_stage_plans_active_idx
    ON collection_stage_plans (is_generic, archived, name);

-- Stage notes knowledge base (#320): Notion-like pages per play. The left
-- menu is derived from the page tree (parent_id + position), rendered as
-- nested lists of icon-suffixed links. `content` holds the Editor.js
-- document (jsonb). Deleting a page cascades to its descendants (parent_id
-- ON DELETE CASCADE). Archived pages are soft-deleted into the "Archived"
-- menu section (visible to stagingNotesAdmin only); their slug stays
-- reserved until the row is hard-deleted.
CREATE TABLE staging_notes_pages (
    id                      uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    play_id                 integer         NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
    slug                    varchar(100)    NOT NULL,
    title                   varchar(200)    NOT NULL,
    icon                    varchar(64)     NOT NULL DEFAULT 'script',
    description             text            NOT NULL DEFAULT '',
    parent_id               uuid            REFERENCES staging_notes_pages(id) ON DELETE CASCADE,
    position                integer         NOT NULL DEFAULT 0, -- order among siblings
    archived                boolean         NOT NULL DEFAULT false,
    content                 jsonb           NOT NULL DEFAULT '{"time":0,"version":"2.28.2","blocks":[]}'::jsonb,
    related_entity_type     varchar(32)     , -- e.g. 'character', 'stageElement'
    related_entity_id       varchar(64)     ,
    last_modified_date      timestamp(0)    NOT NULL DEFAULT now(),
    created_date            timestamp(0)    NOT NULL DEFAULT now(),

    CONSTRAINT staging_notes_slug_unique_per_play UNIQUE (play_id, slug)
);

CREATE INDEX staging_notes_pages_play_idx ON staging_notes_pages (play_id, parent_id, position);

-- Planning (#322): meetings/rehearsals of a play and their participants.
-- Times are stored as timestamptz (UTC); the client displays them in the
-- viewer's local timezone. rrule holds the RRULE string for recurring
-- meetings (NULL = single occurrence). script_line_id optionally anchors
-- the meeting to a script line (act/scene start) — no FK: lines' PK is
-- composite (id, script_id), same approach as staging_notes related_entity_id.
CREATE TABLE meetings (
    id                      uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    play_id                 integer         NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
    title                   varchar(200)    NOT NULL,
    type                    varchar(32)     NOT NULL DEFAULT 'meeting',
    location                varchar(200)    NOT NULL DEFAULT '',
    description             text            NOT NULL DEFAULT '',
    start_ts                timestamptz     NOT NULL,
    end_ts                  timestamptz     NOT NULL,
    rrule                   text            , -- RRULE string for recurring meetings
    script_line_id          uuid            , -- optional anchor to a script line
    created_by              integer         NOT NULL REFERENCES users(id),
    last_modified_date      timestamp(0)    NOT NULL DEFAULT now(),
    created_date            timestamp(0)    NOT NULL DEFAULT now(),

    CONSTRAINT meetings_type_check CHECK (type IN ('rehearsal','read-through','tech','dress','performance','meeting','other')),
    CONSTRAINT meetings_end_after_start CHECK (end_ts > start_ts)
);

CREATE INDEX meetings_play_start_idx ON meetings (play_id, start_ts);

CREATE TABLE meeting_participants (
    meeting_id              uuid            NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
    user_id                 integer         NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status                  varchar(16)     NOT NULL DEFAULT 'invited',

    CONSTRAINT meeting_participants_status_check CHECK (status IN ('invited','optional','accepted','declined')),
    PRIMARY KEY (meeting_id, user_id)
);

-- TTS audio cache (#326): one row per (line, text hash, voice). The mp3 blob
-- lives in the private marivo-tts-cache Garage bucket; rows are written by
-- the worker "render-play-tts" job and served to the client via presigned
-- GET. Playback rate is applied at playback time (playbackRate), not baked
-- into the audio, so it is not part of the cache key.
CREATE TABLE tts_audio_clips (
    id                      uuid            PRIMARY KEY DEFAULT gen_random_uuid(),
    play_id                 integer         NOT NULL REFERENCES plays(id) ON DELETE CASCADE,
    line_id                 uuid            NOT NULL,
    text_hash               char(64)        NOT NULL, -- sha256 hex of the line text
    voice                   varchar(64)     NOT NULL,
    bucket                  varchar(64)     NOT NULL,
    audio_key               varchar(512)    NOT NULL,
    bytes                   bigint          ,
    duration_ms             integer         ,
    status                  varchar(16)     NOT NULL DEFAULT 'pending',
    error_message           text            NOT NULL DEFAULT '',
    created_date            timestamp(0)    NOT NULL DEFAULT now(),
    last_modified_date      timestamp(0)    NOT NULL DEFAULT now(),
    UNIQUE (line_id, text_hash, voice),
    CONSTRAINT tts_audio_clips_status_check CHECK (status IN ('pending','ready','failed'))
);
CREATE INDEX tts_audio_clips_play_idx ON tts_audio_clips (play_id, line_id);
