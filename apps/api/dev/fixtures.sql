INSERT INTO theatrical_genres (
    key
) VALUES ('comedy'), ('drama'), ('tragedy'), ('tragicomedy'), ('vaudeville');

INSERT INTO theatrical_periods (
    key
) VALUES ('ancient_greek'),
('ancient_roman'),
('medieval'),
('renaissance'),
('elizabethan'),
('neoclassical'),
('xviiith'),
('romanticism'),
('realism'),
('naturalism'),
('symbolism'),
('modernism'),
('expressionism'),
('theatre_of_the_absurd'),
('epic_theatre'),
('postmodern'),
('contemporary');

INSERT INTO users (
    clerk_id,
    username,
    full_name,
    primary_email
) VALUES (
    'user_33RCa4UgZwkczOcYLkp16CZw7g9',
    'fellowseb',
    'Sébastien Wauquier',
    'wauquier.sebastien@gmail.com'
);

INSERT INTO users (
    clerk_id,
    username,
    full_name,
    primary_email
) VALUES (
    'user_34D1o5Yq6fQVJZjxILmVY2Y3VXv',
    'johndoe',
    'John Doe',
    'lespetitsbateaux@gmail.com'
);

INSERT INTO scripts (
    checksum,
    characters
) VALUES (
    '5233fe860bdb4f5698293515eb257def',
    '{"47fb7b92-8f82-470e-8ce8-bce37fed1661": "LA MÈRE", "ad69fb0d-dd9e-4ac9-882d-ec3167956484": "LE PÈRE"}'::jsonb
);

INSERT INTO lines (
    id,
    script_id,
    type
) VALUES (
    '3eef33c9-81b3-45ef-9775-fc7e65ec7373',
    1,
    'heading'
);

INSERT INTO lines_contents (
    id,
    script_id,
    type,
    line_id,
    line_type,
    heading_level,
    text,
    checksum,
    version,
    author_id
) VALUES (
    '12ab60c1-5b0b-475d-96c0-c68baa4769a2',
    1,
    'saved_version',
    '3eef33c9-81b3-45ef-9775-fc7e65ec7373',
    'heading',
    0,
    'Crime, Comptines et Châtiment',
    '8504cfdd2da34ffb8c25f448d09d3a59',
    1,
    1
);

INSERT INTO lines (
    id,
    script_id,
    type
) VALUES (
    '0838fecc-28b0-4d3c-86ac-7cb88afeb0d6',
    1,
    'chartext'
);

INSERT INTO lines_contents (
    id,
    script_id,
    type,
    line_id,
    line_type,
    characters,
    text,
    checksum,
    version,
    author_id
) VALUES (
    '0d89a4ee-99e4-44d4-a056-66df1be7638f',
    1,
    'saved_version',
    '0838fecc-28b0-4d3c-86ac-7cb88afeb0d6',
    'chartext',
    '{47fb7b92-8f82-470e-8ce8-bce37fed1661}',
    '(sert)
C est le cabillaud',
    '089f55cba4654dd68991ba90cd0be513',
    3,
    2
);

INSERT INTO lines_contents (
    id,
    script_id,
    type,
    line_id,
    line_type,
    characters,
    text,
    checksum,
    version,
    author_id
) VALUES (
    '411638cf-418b-4c6b-834f-08a05941d0cc',
    1,
    'saved_version',
    '0838fecc-28b0-4d3c-86ac-7cb88afeb0d6',
    'chartext',
    '{47fb7b92-8f82-470e-8ce8-bce37fed1661}',
    '(sert à manger)
C est le cabillaud',
    'db74fc5ad446472296c01b1b30cb7c7e',
    2,
    1
);

INSERT INTO lines_contents (
    id,
    script_id,
    type,
    line_id,
    line_type,
    characters,
    text,
    checksum,
    version,
    author_id
) VALUES (
    'a67b990b-ce44-4efe-a721-93d0604fe19c',
    1,
    'saved_version',
    '0838fecc-28b0-4d3c-86ac-7cb88afeb0d6',
    'chartext',
    '{47fb7b92-8f82-470e-8ce8-bce37fed1661}',
    '(sert à manger)
C est le cabillaud !!! Humm !!!',
    '1c949136597e4d2abda48d2189581f6d',
    1,
    1
);

INSERT INTO lines (
    id,
    script_id,
    type
) VALUES (
    '1f1953d6-d926-4d87-86af-25a12e1c46d5',
    1,
    'chartext'
);

INSERT INTO lines_contents (
    id,
    script_id,
    type,
    line_id,
    line_type,
    characters,
    text,
    checksum,
    version,
    author_id
) VALUES (
    'e4927214-1ddd-4f0f-add6-d8cf93eec626',
    1,
    'saved_version',
    '1f1953d6-d926-4d87-86af-25a12e1c46d5',
    'chartext',
    '{ad69fb0d-dd9e-4ac9-882d-ec3167956484}',
    'Miam !',
    '089f55cba4654dd68991ba90cd0be513',
    1,
    2
);

INSERT INTO lines_contents (
    id,
    script_id,
    type,
    line_id,
    line_type,
    characters,
    text,
    checksum,
    author_id
) VALUES (
    '9e213279-d561-4ff2-9df1-714f3cc703a6',
    1,
    'shared_draft',
    '1f1953d6-d926-4d87-86af-25a12e1c46d5',
    'chartext',
    '{ad69fb0d-dd9e-4ac9-882d-ec3167956484}',
    'Manngerrrrr !',
    '9e213279d5614ff29df1714f3cc703a6',
    1
);

UPDATE scripts
    SET checksum = '9c6b488519c84afca2c5e675fbde55b5',
        lines_order = '{3eef33c9-81b3-45ef-9775-fc7e65ec7373,0838fecc-28b0-4d3c-86ac-7cb88afeb0d6,1f1953d6-d926-4d87-86af-25a12e1c46d5}'
    WHERE id = 1;

INSERT INTO plays (
    title,
    uri,
    created_date,
    last_modified_date,
    creator_id,
    owner_id,
    script_id
) VALUES (
    'Huit femmes',
    '60a5d6b2-8b28-465d-bdb7-57433d8834f5',
    now() + interval '1 day',
    now() + interval '1 day',
    1,
    2,
    1
);

INSERT INTO roles (
    name,
    play_id,
    permissions
) VALUES (
    'Comedian',
    1,
      '{"scriptRead": true,
      "scriptWriteSharedDrafts": true,
      "scriptWrite": true,
      "stagingNotesRead": true,
      "stagingNotesWrite": false,
      "blockingRead": true,
      "blockingWrite": false,
      "memorizeRead": true,
      "planningRead": true,
      "planningWrite": false,
      "settingsRead": true,
      "settingsWrite": false}'::jsonb
);

INSERT INTO invites (
    uri,
    invited_user_id,
    play_id,
    status,
    sent_date,
    role_id
) VALUES (
    '26a0c7b0-8809-4178-8cf5-5edea6d1c6ee',
    1,
    1,
    'pending',
    now(),
    1
);







-- Public-domain collection fixtures: 54 scripts by Marivaux, Molière and Shakespeare
-- (light fake line content, real metadata) to exercise pagination, filtering and
-- the sticky author groups in the collection UI.
DO $$
DECLARE
  r record;
  sid integer;
  head_id uuid;
  text_id uuid;
  c1 uuid;
  c2 uuid;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('Pierre de Marivaux', 'Le Jeu de l''amour et du hasard', 'fr', 'comedy', 'xviiith', 'Un valet et sa maîtresse échangent leurs rôles pour tester leurs sentiments.', 4, 2, 2),
    ('Pierre de Marivaux', 'Les Fausses Confidences', 'fr', 'comedy', 'xviiith', 'Dorante, amoureux d''Araminte, se fait passer pour un autre via son valet.', 5, 3, 3),
    ('Pierre de Marivaux', 'Le Legs', 'fr', 'comedy', 'xviiith', 'Un valet hérite de tout ce que son maître ne donne pas.', 6, 4, 4),
    ('Pierre de Marivaux', 'La Dispute', 'fr', 'comedy', 'xviiith', 'Quatre jeunes gens débattent pour savoir quel sexe est le plus inconstant.', 7, 5, 2),
    ('Pierre de Marivaux', 'L''Épreuve', 'fr', 'comedy', 'xviiith', 'Un jeune homme prouve sa fidélité en résistant aux avances d''une coquette.', 8, 2, 3),
    ('Pierre de Marivaux', 'La Seconde Surprise', 'fr', 'comedy', 'xviiith', 'La soubrette et le valet trament pour marier leurs maîtres.', 9, 3, 4),
    ('Pierre de Marivaux', 'Le Triomphe de l''amour', 'fr', 'comedy', 'xviiith', 'Sur l''île de la Dispute, l''Amour règne en maître.', 10, 4, 2),
    ('Pierre de Marivaux', 'L''Île des esclaves', 'fr', 'comedy', 'xviiith', 'Maîtres et valets échangent leurs places sur une île.', 11, 5, 3),
    ('Pierre de Marivaux', 'La Double Inconstance', 'fr', 'comedy', 'xviiith', 'Deux amants inconstants se piègent mutuellement.', 4, 2, 4),
    ('Pierre de Marivaux', 'Arlequin poli par l''amour', 'fr', 'comedy', 'xviiith', 'Arlequin devient spirituel pour séduire une bergère.', 5, 3, 2),
    ('Pierre de Marivaux', 'Le Prince travesti', 'fr', 'comedy', 'xviiith', 'Un prince déguisé teste la vertu d''une princesse.', 6, 4, 3),
    ('Pierre de Marivaux', 'La Colonie', 'fr', 'comedy', 'xviiith', 'Hommes et femmes d''une colonie se disputent le pouvoir.', 7, 5, 4),
    ('Pierre de Marivaux', 'Les Acteurs de bonne foi', 'fr', 'comedy', 'xviiith', 'Une troupe d''amateurs répète une pièce dans le désordre.', 8, 2, 2),
    ('Pierre de Marivaux', 'Le Menteur', 'fr', 'comedy', 'xviiith', 'Dorante ment avec talent pour séduire deux femmes.', 9, 3, 3),
    ('Pierre de Marivaux', 'L''Heureux Stratagème', 'fr', 'comedy', 'xviiith', 'Deux amants feignent la rupture pour piéger l''autre.', 10, 4, 4),
    ('Pierre de Marivaux', 'La Serre d''amour', 'fr', 'comedy', 'xviiith', 'Un jardinier amoureux prosecute sa belle.', 11, 5, 2),
    ('Pierre de Marivaux', 'Le Paysan parvenu', 'fr', 'comedy', 'xviiith', 'Jacob monte à Paris et grimpe l''échelle sociale.', 4, 2, 3),
    ('Pierre de Marivaux', 'La Vie de Marianne', 'fr', 'comedy', 'xviiith', 'Les mémoires d''une jeune femme confrontée à l''amour.', 5, 3, 4),
    ('Molière', 'Tartuffe', 'fr', 'comedy', 'xviiith', 'Un faux dévot s''installe chez Orgon et convoite sa maison et sa fille.', 6, 4, 2),
    ('Molière', 'Le Misanthrope', 'fr', 'comedy', 'xviiith', 'Alceste déteste la société et ses compromissions.', 7, 5, 3),
    ('Molière', 'Dom Juan', 'fr', 'comedy', 'xviiith', 'Le séducteur insolentdéfie la morale et le ciel.', 8, 2, 4),
    ('Molière', 'L''Avare', 'fr', 'comedy', 'xviiith', 'Harpagon cache son argent et veut marier ses enfants contre leur gré.', 9, 3, 2),
    ('Molière', 'Le Bourgeois gentilhomme', 'fr', 'comedy', 'xviiith', 'Monsieur Jourdain rêve de noblesse et se fait plumer.', 10, 4, 3),
    ('Molière', 'Les Fourberies de Scapin', 'fr', 'comedy', 'xviiith', 'Scapin tire les ficelles pour marier deux jeunes gens.', 11, 5, 4),
    ('Molière', 'L''École des femmes', 'fr', 'comedy', 'xviiith', 'Arnoldhe veut une épouse ignorante et se fait berner.', 4, 2, 2),
    ('Molière', 'Le Malade imaginaire', 'fr', 'comedy', 'xviiith', 'Argan se croit malade et se fait soigner à outrance.', 5, 3, 3),
    ('Molière', 'Les Précieuses ridicules', 'fr', 'comedy', 'xviiith', 'Deux jeunes filles affectent un langage précieux.', 6, 4, 4),
    ('Molière', 'L''École des maris', 'fr', 'comedy', 'xviiith', 'Deux tuteurs opposés élèvent différemment leurs pupilles.', 7, 5, 2),
    ('Molière', 'Sganarelle ou le Cocu imaginaire', 'fr', 'comedy', 'xviiith', 'Un jaloux croit tout ce qu''on lui dit.', 8, 2, 3),
    ('Molière', 'Le Dépit amoureux', 'fr', 'comedy', 'xviiith', 'Valère et Lucile se brouillent pour une brouille.', 9, 3, 4),
    ('Molière', 'Amphitryon', 'fr', 'comedy', 'xviiith', 'Jupiter usurpe la place d''Amphitryon auprès d''Alcmène.', 10, 4, 2),
    ('Molière', 'George Dandin', 'fr', 'comedy', 'xviiith', 'Un bourgeois épouse une paysanne qui se venge.', 11, 5, 3),
    ('Molière', 'Monsieur de Pourcea', 'fr', 'comedy', 'xviiith', 'On fait croire à un provincial qu''il est atteint de folie.', 4, 2, 4),
    ('Molière', 'Le Mariage forcé', 'fr', 'comedy', 'xviiith', 'Sganarelle veut échapper au mariage par la fuite.', 5, 3, 2),
    ('Molière', 'L''Impromptu de Versailles', 'fr', 'comedy', 'xviiith', 'Molière improvise une pièce devant le Roi.', 6, 4, 3),
    ('Molière', 'La Critique de l''École des femmes', 'fr', 'comedy', 'xviiith', 'Des salonnières critiquent la pièce en la jouant.', 7, 5, 4),
    ('William Shakespeare', 'Hamlet', 'en', 'tragedy', 'elizabethan', 'Le prince de Danemark venge son père assassiné par son oncle.', 8, 2, 2),
    ('William Shakespeare', 'Macbeth', 'en', 'tragedy', 'elizabethan', 'Un général ambitieux bascule dans le meurtre pour le trône.', 9, 3, 3),
    ('William Shakespeare', 'Romeo and Juliet', 'en', 'tragedy', 'elizabethan', 'Deux amants de familles ennemies vivent un amour fatal.', 10, 4, 4),
    ('William Shakespeare', 'Othello', 'en', 'tragedy', 'elizabethan', 'La jalousie d''Iago détruit le mariage d''Othello.', 11, 5, 2),
    ('William Shakespeare', 'King Lear', 'en', 'tragedy', 'elizabethan', 'Un roi déchu sombre dans la folie après avoir chassé sa fille fidèle.', 4, 2, 3),
    ('William Shakespeare', 'The Tempest', 'en', 'tragicomedy', 'elizabethan', 'Un magicien exilé complote sa vengeance sur une île.', 5, 3, 4),
    ('William Shakespeare', 'Twelfth Night', 'en', 'comedy', 'elizabethan', 'Viola, déguisée en garçon, sème la confusion à Illyrie.', 6, 4, 2),
    ('William Shakespeare', 'A Midsummer Night''s Dream', 'en', 'comedy', 'elizabethan', 'Amants et fées se perdent dans une forêt enchantée.', 7, 5, 3),
    ('William Shakespeare', 'Much Ado About Nothing', 'en', 'comedy', 'elizabethan', 'Benedick et Beatrice se détestent avant de s''aimer.', 8, 2, 4),
    ('William Shakespeare', 'As You Like It', 'en', 'comedy', 'elizabethan', 'Rosalinde exilée trouve l''amour dans la forêt d''Arden.', 9, 3, 2),
    ('William Shakespeare', 'Julius Caesar', 'en', 'tragedy', 'elizabethan', 'La conjuration contre César divise Rome.', 10, 4, 3),
    ('William Shakespeare', 'Richard III', 'en', 'tragedy', 'elizabethan', 'Un prince difforme intrigue pour le trône d''Angleterre.', 11, 5, 4),
    ('William Shakespeare', 'Henry V', 'en', 'tragedy', 'elizabethan', 'Le jeune roi mène l''Angleterre à la victoire d''Azincourt.', 4, 2, 2),
    ('William Shakespeare', 'The Merchant of Venice', 'en', 'comedy', 'elizabethan', 'Un marchand prête sa chair pour un ami.', 5, 3, 3),
    ('William Shakespeare', 'Antony and Cleopatra', 'en', 'tragedy', 'elizabethan', 'Le général romain succombe à la reine d''Égypte.', 6, 4, 4),
    ('William Shakespeare', 'Coriolanus', 'en', 'tragedy', 'elizabethan', 'Un héros romain devient son propre ennemi.', 7, 5, 2),
    ('William Shakespeare', 'Titus Andronicus', 'en', 'tragedy', 'elizabethan', 'La vengeance dégénère en bain de sang à Rome.', 8, 2, 3),
    ('William Shakespeare', 'The Winter''s Tale', 'en', 'tragicomedy', 'elizabethan', 'Un roi jaloux sépare sa famille pendant seize ans.', 9, 3, 4)
  ) AS t(author, title, lang, genre, period, synopsis, roles, male, female)
  LOOP
    c1 := gen_random_uuid();
    c2 := gen_random_uuid();
    head_id := gen_random_uuid();
    text_id := gen_random_uuid();
    INSERT INTO scripts (checksum, characters, lines_order)
      VALUES ('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', jsonb_build_object(c1::text, 'HERO', c2::text, 'HEROINE'), ARRAY[head_id, text_id])
      RETURNING id INTO sid;
    INSERT INTO lines (id, script_id, type) VALUES (head_id, sid, 'heading');
    INSERT INTO lines_contents (id, script_id, type, line_id, line_type, heading_level, text, checksum, version, author_id)
      VALUES (gen_random_uuid(), sid, 'saved_version', head_id, 'heading', 1, r.title, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 1, 1);
    INSERT INTO lines (id, script_id, type) VALUES (text_id, sid, 'chartext');
    INSERT INTO lines_contents (id, script_id, type, line_id, line_type, characters, text, checksum, version, author_id)
      VALUES (gen_random_uuid(), sid, 'saved_version', text_id, 'chartext', ARRAY[c1], 'A line of the play.', 'cccccccccccccccccccccccccccccccc', 1, 1);
    INSERT INTO public_domain_plays (uri, title, author, lang, number_of_roles, number_of_male_roles, number_of_female_roles, genre, period, synopsis, script_id)
      VALUES (gen_random_uuid()::varchar, r.title, r.author, r.lang, r.roles, r.male, r.female, r.genre, r.period, r.synopsis, sid);
  END LOOP;
END $$;

-- Stage floorplan library seeds (#230, picker #307): built-in generic
-- layouts plus a couple of real venues. Geometry follows the app's default
-- plan convention (stage-state.lib.ts): integer mm, origin = top-left, y
-- down; walls 100 mm thick; the plan's height includes a 2 m audience strip
-- downstage of the stage-front line, where the red armchair seats sit (never
-- on the stage itself). `state` matches StagePlanStateSchema.
DO $$
DECLARE
  wall_t CONSTANT integer := 100;    -- WALL_THICKNESS_MM
  audience CONSTANT integer := 2000; -- AUDIENCE_DEPTH_MM
  gap CONSTANT integer := 400;       -- AUDIENCE_GAP_MM
  seat_w CONSTANT integer := 600;    -- ARMCHAIR_SIZE_MM.width
  seat_h CONSTANT integer := 450;    -- ARMCHAIR_SIZE_MM.height
  pitch_x CONSTANT integer := 800;   -- ARMCHAIR_PITCH_MM
  pitch_y CONSTANT integer := 550;   -- ARMCHAIR_ROW_PITCH_MM
  seat_rows CONSTANT integer := 3;   -- ARMCHAIR_ROWS

  spec record;
  wall_spec record;
  plan_w integer;
  plan_h integer;
  els jsonb;
  x integer;
  y integer;
  r integer;
  k integer;
  ang double precision;
  n integer;
BEGIN
  FOR spec IN
    SELECT * FROM (VALUES
      -- name, stage_w, stage_h, kind, is_generic, layout_type, theatre_name, city, country
      ('Proscenium 12 x 8 m',   12000, 8000, 'front', true,  'proscenium', null, null, null),
      ('Thrust 10 x 8 m',       10000, 8000, 'front', true,  'thrust',     null, null, null),
      ('Black box 8 x 6 m',      8000, 6000, 'front', true,  'blackbox',   null, null, null),
      ('Traverse 14 x 6 m',     14000, 6000, 'both',  true,  'traverse',   null, null, null),
      ('Round stage 9 m',       12000, 12000, 'round', true, 'arena',     null, null, null),
      ('Rehearsal room 8 x 6 m', 8000, 6000, 'room',  true,  null,        null, null, null),
      ('Cartoucherie 16 x 9 m', 16000, 9000, 'venue', false, null, 'Théâtre du Soleil', 'Paris', 'France'),
      ('Rond-Point 12 x 7 m',   12000, 7000, 'venue', false, null, 'Théâtre du Rond-Point', 'Paris', 'France')
    ) AS t(name, stage_w, stage_h, kind, is_generic, layout_type, theatre_name, city, country)
  LOOP
    els := '[]'::jsonb;
    n := 0;

    IF spec.kind = 'room' THEN
      -- closed room: 4 walls, no audience
      plan_w := spec.stage_w;
      plan_h := spec.stage_h;
      FOR wall_spec IN SELECT * FROM (VALUES
        ('wall-back', 0, 0, plan_w, wall_t),
        ('wall-front', 0, plan_h - wall_t, plan_w, wall_t),
        ('wall-left', 0, 0, wall_t, plan_h),
        ('wall-right', plan_w - wall_t, 0, wall_t, plan_h)
      ) AS t(id, x, y, w, h) LOOP
        els := els || jsonb_build_array(jsonb_build_object(
          'id', wall_spec.id, 'semantics', jsonb_build_object('type', 'wall'),
          'geometry', jsonb_build_object('kind', 'rect', 'xMm', wall_spec.x, 'yMm', wall_spec.y,
                                         'widthMm', wall_spec.w, 'heightMm', wall_spec.h)));
      END LOOP;

    ELSIF spec.kind = 'round' THEN
      -- arena: round stage (24-gon) in the middle, armchairs all around
      plan_w := spec.stage_w;
      plan_h := spec.stage_h;
      els := els || jsonb_build_array(jsonb_build_object(
        'id', 'stage-circle', 'semantics', jsonb_build_object('type', 'generic'),
        'style', jsonb_build_object('role', 'stageFront'),
        'geometry', jsonb_build_object('kind', 'path', 'points',
          (SELECT jsonb_agg(jsonb_build_object(
             'xMm', round(6000 + 4500 * cos(2 * pi() * g / 24))::int,
             'yMm', round(6000 + 4500 * sin(2 * pi() * g / 24))::int) ORDER BY g)
           FROM generate_series(0, 23) AS g))));
      FOR k IN 0..15 LOOP
        ang := 2 * pi() * k / 16;
        els := els || jsonb_build_array(jsonb_build_object(
          'id', 'seat-' || k,
          'semantics', jsonb_build_object('type', 'seat'),
          'geometry', jsonb_build_object('kind', 'rect',
            'xMm', round(6000 + 5500 * cos(ang))::int - 300,
            'yMm', round(6000 + 5500 * sin(ang))::int - 225,
            'widthMm', seat_w, 'heightMm', seat_h),
          'style', jsonb_build_object('role', 'armchair')));
      END LOOP;

    ELSE
      -- 'front' / 'venue': audience strip downstage; 'both' (traverse): stage
      -- strip in the middle, audience on both long sides
      IF spec.kind = 'both' THEN
        plan_w := spec.stage_w;
        plan_h := spec.stage_h + 2 * audience;
      ELSE
        plan_w := spec.stage_w;
        plan_h := spec.stage_h + audience;
      END IF;

      -- walls: venues get a closed auditorium; stage layouts keep the
      -- downstage edge open (front) or only the short ends (traverse)
      FOR wall_spec IN SELECT * FROM (VALUES
        ('wall-back', 0, 0, plan_w, wall_t),
        ('wall-front', 0, plan_h - wall_t, plan_w, wall_t),
        ('wall-left', 0, 0, wall_t, plan_h),
        ('wall-right', plan_w - wall_t, 0, wall_t, plan_h)
      ) AS t(id, x, y, w, h) LOOP
        IF (spec.kind = 'venue' OR spec.kind = 'front')
           AND wall_spec.id IN ('wall-back', 'wall-left', 'wall-right')
           OR spec.kind = 'venue' AND wall_spec.id = 'wall-front'
           OR spec.kind = 'both' AND wall_spec.id IN ('wall-left', 'wall-right') THEN
          els := els || jsonb_build_array(jsonb_build_object(
            'id', wall_spec.id, 'semantics', jsonb_build_object('type', 'wall'),
            'geometry', jsonb_build_object('kind', 'rect', 'xMm', wall_spec.x, 'yMm', wall_spec.y,
                                           'widthMm', wall_spec.w, 'heightMm', wall_spec.h)));
        END IF;
      END LOOP;

      -- stage-front line(s)
      IF spec.kind = 'both' THEN
        els := els || jsonb_build_array(
          jsonb_build_object('id', 'stage-front-up', 'semantics', jsonb_build_object('type', 'generic'),
            'style', jsonb_build_object('role', 'stageFront'),
            'geometry', jsonb_build_object('kind', 'path', 'points', jsonb_build_array(
              jsonb_build_object('xMm', 0, 'yMm', audience),
              jsonb_build_object('xMm', plan_w, 'yMm', audience)))),
          jsonb_build_object('id', 'stage-front-down', 'semantics', jsonb_build_object('type', 'generic'),
            'style', jsonb_build_object('role', 'stageFront'),
            'geometry', jsonb_build_object('kind', 'path', 'points', jsonb_build_array(
              jsonb_build_object('xMm', 0, 'yMm', audience + spec.stage_h),
              jsonb_build_object('xMm', plan_w, 'yMm', audience + spec.stage_h)))));
      ELSE
        els := els || jsonb_build_array(jsonb_build_object(
          'id', 'stage-front', 'semantics', jsonb_build_object('type', 'generic'),
          'style', jsonb_build_object('role', 'stageFront'),
          'geometry', jsonb_build_object('kind', 'path', 'points', jsonb_build_array(
            jsonb_build_object('xMm', 0, 'yMm', spec.stage_h),
            jsonb_build_object('xMm', plan_w, 'yMm', spec.stage_h)))));
      END IF;

      -- armchair seats (red, style role 'armchair') in the audience area only
      IF spec.kind = 'both' THEN
        FOR r IN 0..seat_rows - 1 LOOP
          y := gap + r * pitch_y; -- upstage block
          x := 400;
          WHILE x + seat_w <= plan_w - 400 LOOP
            n := n + 1;
            els := els || jsonb_build_array(jsonb_build_object(
              'id', 'seat-' || chr(65 + r) || '-' || n,
              'semantics', jsonb_build_object('type', 'seat', 'row', chr(65 + r)),
              'geometry', jsonb_build_object('kind', 'rect', 'xMm', x, 'yMm', y,
                                             'widthMm', seat_w, 'heightMm', seat_h),
              'style', jsonb_build_object('role', 'armchair')));
            x := x + pitch_x;
          END LOOP;
          y := audience + spec.stage_h + gap + r * pitch_y; -- downstage block
          x := 400;
          WHILE x + seat_w <= plan_w - 400 LOOP
            n := n + 1;
            els := els || jsonb_build_array(jsonb_build_object(
              'id', 'seat-' || chr(65 + r) || 'b-' || n,
              'semantics', jsonb_build_object('type', 'seat', 'row', chr(65 + r)),
              'geometry', jsonb_build_object('kind', 'rect', 'xMm', x, 'yMm', y,
                                             'widthMm', seat_w, 'heightMm', seat_h),
              'style', jsonb_build_object('role', 'armchair')));
            x := x + pitch_x;
          END LOOP;
        END LOOP;
      ELSE
        FOR r IN 0..seat_rows - 1 LOOP
          y := spec.stage_h + gap + r * pitch_y;
          x := 400;
          WHILE x + seat_w <= plan_w - 400 LOOP
            n := n + 1;
            els := els || jsonb_build_array(jsonb_build_object(
              'id', 'seat-' || chr(65 + r) || '-' || n,
              'semantics', jsonb_build_object('type', 'seat', 'row', chr(65 + r)),
              'geometry', jsonb_build_object('kind', 'rect', 'xMm', x, 'yMm', y,
                                             'widthMm', seat_w, 'heightMm', seat_h),
              'style', jsonb_build_object('role', 'armchair')));
            x := x + pitch_x;
          END LOOP;
        END LOOP;
      END IF;
    END IF;

    INSERT INTO collection_stage_plans (name, state, is_generic, layout_type, theatre_name, city, country)
    VALUES (
      spec.name,
      jsonb_build_object(
        'schemaVersion', 1,
        'plan', jsonb_build_object(
          'collectionStagePlanId', null,
          'name', spec.name,
          'dimensionsMm', jsonb_build_object('width', plan_w, 'height', plan_h),
          'background', jsonb_build_object('locked', true, 'elements', els)
        ),
        'elements', '[]'::jsonb
      ),
      spec.is_generic, spec.layout_type, spec.theatre_name, spec.city, spec.country
    );
  END LOOP;
END $$;
