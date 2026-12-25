import type { PoolClient } from "pg";
import { catalogueFood } from "../../infrastructure/repositories/catalogue-repository";
import { check } from "../../domain/problem";
import { cartSnapshot } from "./cart-session";
import type { Profile } from "../../../shared/types/profile";
import type { Saved } from "../../../shared/schemas/saved";

type Line = { d: unknown; r: unknown; quantity: number };
type Snapshot = {
  name: string;
  email: string | null;
  profile: Profile;
  saved: Saved | null;
  shared: boolean;
  version: number;
  items: Line[] | null;
};

// A single statement gives a consistent personal cart and profile without
// taking write locks. Group membership and expiry use the locked cart path.
export async function readHome(c: PoolClient, uid: string) {
  const {
    rows: [row],
  } = await c.query<Snapshot>(
    `select u.name,case when u.email<>u.id||'@demo.invalid' then u.email end as email,
      p.data-'saved' as profile,p.data->'saved' as saved,
      c.room is not null or exists(select 1 from members m join carts g using(owner)
         where m.uid=p.uid and g.room=p.active_room and g.expires>now()) as shared,coalesce(c.version,0) as version,
      (select jsonb_agg(jsonb_build_object('d',d.record,'r',r.record,'quantity',i.qty) order by i.dish)
       from items i join dishes d on i.dish=d.id join restaurants r on r.id=d.restaurant_id
       where i.owner=p.uid and i.uid=p.uid) as items
     from profiles p join "user" u on p.uid=u.id left join carts c on c.owner=p.uid
     where p.uid=$1`,
    [uid],
  );
  check(row, "Unknown account.", 401);
  const { name, email, profile, saved, shared, version } = row;
  const user = { name, email, profile, saved };
  if (shared) return { user, cart: undefined };
  const items = (row.items ?? []).map((line) => {
    const { food, place } = catalogueFood(line, profile);
    check(place.city === profile.city, "Dish unavailable in this city.");
    return {
      ...food,
      quantity: line.quantity,
      member: uid,
      by: name,
      mine: true,
    };
  });
  return { user, cart: cartSnapshot(items, profile, version) };
}
