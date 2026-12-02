BEGIN;
SELECT plan(5);

INSERT INTO public.restaurants (id, slug, name, status)
VALUES
  ('00000000-0000-4000-8000-000000000861', 'analytics-impression-published-a', 'Analytics impression published A', 'published'),
  ('00000000-0000-4000-8000-000000000862', 'analytics-impression-published-b', 'Analytics impression published B', 'published'),
  ('00000000-0000-4000-8000-000000000863', 'analytics-impression-draft', 'Analytics impression draft', 'draft');

INSERT INTO public.categories (id, restaurant_id, name, is_visible)
VALUES
  ('00000000-0000-4000-8000-000000000871', '00000000-0000-4000-8000-000000000861', 'Visible category', true),
  ('00000000-0000-4000-8000-000000000872', '00000000-0000-4000-8000-000000000861', 'Hidden category', false),
  ('00000000-0000-4000-8000-000000000873', '00000000-0000-4000-8000-000000000862', 'Foreign category', true),
  ('00000000-0000-4000-8000-000000000874', '00000000-0000-4000-8000-000000000863', 'Draft category', true);

INSERT INTO public.dishes (id, restaurant_id, category_id, name, price, is_active)
VALUES
  ('00000000-0000-4000-8000-000000000881', '00000000-0000-4000-8000-000000000861', '00000000-0000-4000-8000-000000000871', 'Active visible dish', 10, true),
  ('00000000-0000-4000-8000-000000000882', '00000000-0000-4000-8000-000000000861', '00000000-0000-4000-8000-000000000871', 'Inactive dish', 10, false),
  ('00000000-0000-4000-8000-000000000883', '00000000-0000-4000-8000-000000000861', '00000000-0000-4000-8000-000000000872', 'Hidden category dish', 10, true),
  ('00000000-0000-4000-8000-000000000884', '00000000-0000-4000-8000-000000000862', '00000000-0000-4000-8000-000000000873', 'Foreign dish', 10, true),
  ('00000000-0000-4000-8000-000000000885', '00000000-0000-4000-8000-000000000863', '00000000-0000-4000-8000-000000000874', 'Draft dish', 10, true);

SELECT pg_catalog.set_config('request.jwt.claim.sub', '', true);
SELECT pg_catalog.set_config('request.jwt.claims', '{"role":"anon"}', true);
SET LOCAL ROLE anon;

SELECT lives_ok(
  $$INSERT INTO public.dish_events (restaurant_id, dish_id, category_id, event_type, session_id)
    VALUES ('00000000-0000-4000-8000-000000000861', '00000000-0000-4000-8000-000000000881', '00000000-0000-4000-8000-000000000871', 'dish_impression', '00000000-0000-4000-8000-000000000891')$$,
  'anonymous callers can record a qualified exposure for an active dish in a published restaurant'
);
SELECT throws_ok(
  $$INSERT INTO public.dish_events (restaurant_id, dish_id, category_id, event_type, session_id)
    VALUES ('00000000-0000-4000-8000-000000000861', '00000000-0000-4000-8000-000000000882', '00000000-0000-4000-8000-000000000871', 'dish_impression', '00000000-0000-4000-8000-000000000892')$$,
  '42501',
  'new row violates row-level security policy for table "dish_events"',
  'anonymous callers cannot record exposures for inactive dishes'
);
SELECT throws_ok(
  $$INSERT INTO public.dish_events (restaurant_id, dish_id, category_id, event_type, session_id)
    VALUES ('00000000-0000-4000-8000-000000000861', '00000000-0000-4000-8000-000000000883', '00000000-0000-4000-8000-000000000872', 'dish_impression', '00000000-0000-4000-8000-000000000893')$$,
  '42501',
  'new row violates row-level security policy for table "dish_events"',
  'anonymous callers cannot record exposures for dishes in hidden categories'
);
SELECT throws_ok(
  $$INSERT INTO public.dish_events (restaurant_id, dish_id, category_id, event_type, session_id)
    VALUES ('00000000-0000-4000-8000-000000000863', '00000000-0000-4000-8000-000000000885', '00000000-0000-4000-8000-000000000874', 'dish_impression', '00000000-0000-4000-8000-000000000894')$$,
  '42501',
  'new row violates row-level security policy for table "dish_events"',
  'anonymous callers cannot record exposures for draft restaurants'
);
SELECT throws_ok(
  $$INSERT INTO public.dish_events (restaurant_id, dish_id, category_id, event_type, session_id)
    VALUES ('00000000-0000-4000-8000-000000000861', '00000000-0000-4000-8000-000000000884', '00000000-0000-4000-8000-000000000873', 'dish_impression', '00000000-0000-4000-8000-000000000895')$$,
  '42501',
  'new row violates row-level security policy for table "dish_events"',
  'anonymous callers cannot associate an exposure with another restaurant dish'
);

SELECT * FROM finish();
ROLLBACK;
