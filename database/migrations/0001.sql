CREATE TABLE IF NOT EXISTS "user" (id text primary key, name text not null, email text unique not null, "emailVerified" boolean not null default false,image text,"createdAt" timestamptz default now(),"updatedAt" timestamptz default now());
CREATE TABLE IF NOT EXISTS session (id text primary key,"userId" text references "user" on delete cascade,"expiresAt" timestamptz not null,token text unique not null,"ipAddress" text,"userAgent" text,"createdAt" timestamptz,"updatedAt" timestamptz);
CREATE TABLE IF NOT EXISTS account (id text primary key,"userId" text references "user" on delete cascade,"accountId" text,"providerId" text,"accessToken" text,"refreshToken" text,"idToken" text,"accessTokenExpiresAt" timestamptz,"refreshTokenExpiresAt" timestamptz,scope text,password text,"createdAt" timestamptz,"updatedAt" timestamptz);
CREATE TABLE IF NOT EXISTS verification(id text primary key, identifier text,value text,"expiresAt" timestamptz,"createdAt" timestamptz,"updatedAt" timestamptz);
CREATE TABLE IF NOT EXISTS restaurants(id text primary key, record jsonb not null);
CREATE INDEX IF NOT EXISTS bycity ON restaurants ((record->>'city'));
CREATE TABLE IF NOT EXISTS dishes(id text primary key,restaurant_id text references restaurants,record jsonb not null);
CREATE INDEX IF NOT EXISTS byrestaurant ON dishes(restaurant_id);
CREATE TABLE IF NOT EXISTS profiles(uid text primary key references "user" on delete cascade, data jsonb not null, active_room text);
CREATE TABLE IF NOT EXISTS tokens(hash text primary key,uid text references "user" on delete cascade,expires timestamptz default now()+interval '24 hours',kind text not null);
CREATE TABLE IF NOT EXISTS carts(owner text primary key references profiles on delete cascade,version int default 0,room text unique,expires timestamptz,locked boolean default false);
CREATE TABLE IF NOT EXISTS members(owner text references carts on delete cascade,uid text references profiles on delete cascade,primary key(owner,uid));
CREATE TABLE IF NOT EXISTS items(owner text references carts on delete cascade,uid text references profiles on delete cascade,dish text references dishes,qty int check(qty between 1 and 99),primary key(owner,uid,dish));
CREATE TABLE IF NOT EXISTS confirmations(id uuid primary key default gen_random_uuid(),uid text references profiles on delete cascade,version int, snapshot text,expires timestamptz default now()+interval '5 minutes',challenged boolean default false);
CREATE INDEX IF NOT EXISTS confirmations_user ON confirmations(uid);
CREATE TABLE IF NOT EXISTS orders(id uuid primary key default gen_random_uuid(),uid text references profiles on delete cascade,created timestamptz default now(),cancelled boolean default false,summary jsonb not null);
CREATE INDEX IF NOT EXISTS order_history ON orders(uid,created desc);
CREATE TABLE IF NOT EXISTS conversations(id uuid primary key default gen_random_uuid(), uid text references profiles on delete cascade, state jsonb default '{}',title text, updated timestamptz default now());
CREATE TABLE IF NOT EXISTS messages(id bigserial primary key,cid uuid references conversations on delete cascade,body jsonb not null);
CREATE INDEX IF NOT EXISTS bythread ON messages(cid,id);
CREATE TABLE IF NOT EXISTS limits(key text primary key, hits int default 1,expires timestamptz default now()+interval '1 min');

CREATE TABLE IF NOT EXISTS cart_requests(
 uid text references profiles on delete cascade, key text, fingerprint text not null,
 created timestamptz default now(), primary key(uid,key)
);
