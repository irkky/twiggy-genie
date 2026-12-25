import type { PoolClient } from "pg";
import { allowed } from "../../domain/policies/dietary-policy";
import { check } from "../../domain/problem";
import type { Profile } from "../../../shared/types/profile";
import type { Cart } from "../../../shared/types/cart";
import type { Food } from "../../../shared/types/food";
import { CatalogueRepository } from "../../infrastructure/repositories/catalogue-repository";
const linesSql = `select i.dish,i.qty,i.uid,u.name,p.data-'saved' as data
  from items i join "user" u on i.uid=u.id join profiles p on p.uid=i.uid
  where owner=$1 order by dish,i.uid`;
const bumpSql = `with invalidated as (delete from confirmations where uid=$1),
  bumped as (update carts set version=version+1 where owner=$1 returning version)`;

export async function context(
  c: PoolClient,
  uid: string,
  selection: "city" | "cart" | "none" = "none",
  requested?: string,
) {
  // Serialize profile edits while allowing foreign-key references from chat and cart requests.
  const {
    rows: [u],
  } = await c.query("select * from profiles where uid=$1 for no key update", [
    uid,
  ]);
  check(u, "Unknown account.", 401);
  const { saved, ...p }: Profile & { saved?: unknown } = u.data;
  const shared =
    u.active_room &&
    (
      await c.query(
        "select carts.* from carts join members using(owner) where room=$1 and uid=$2 and expires>now() for update of carts",
        [u.active_room, uid],
      )
    ).rows[0];
  const row: {
    owner: string;
    version: number;
    room: string | null;
    expires: Date;
    locked: boolean;
  } =
    shared ??
    (await c.query("select * from carts where owner=$1 for update", [uid]))
      .rows[0] ??
    (await c.query("insert into carts(owner) values ($1) returning *", [uid]))
      .rows[0];
  const owner: string = row.owner;
  if (row.room && new Date(row.expires).getTime() <= Date.now()) {
    await dissolve(c, owner);
    row.version++;
    row.room = null;
  }
  const group = !!row.room && new Date(row.expires).getTime() > Date.now();
  const host = owner === uid;
  const hp: Profile = host
    ? p
    : (
        await c.query(
          "select data-'saved' as data from profiles where uid=$1",
          [owner],
        )
      ).rows[0].data;
  const { foods, rests, find } = await new CatalogueRepository(c).load(
    hp,
    owner,
    selection,
    requested,
  );
  const eligible = (d: Food) => allowed(d, p) && allowed(d, hp);
  async function view(validate = false): Promise<Cart> {
    const { rows } = await c.query(linesSql, [owner]);
    return assemble(rows, validate);
  }
  // Item changes have already executed in this transaction. Return the
  // authoritative rows and invalidate the previous preview in one trip.
  async function finishEdit() {
    const { rows } = await c.query(bumpSql + " " + linesSql, [owner]);
    row.version++;
    return assemble(rows, true);
  }
  function assemble(
    rows: import("pg").QueryResultRow[],
    validate: boolean,
  ): Cart {
    const items = rows.map((x) => {
      const d = find(x.dish);
      if (validate)
        check(
          d.open && allowed(d, hp) && allowed(d, x.data),
          "A dish is unavailable or conflicts with a participant profile.",
        );
      return {
        ...d,
        quantity: x.qty,
        member: x.uid,
        by: x.name,
        mine: x.uid === uid,
      };
    });
    return cartSnapshot(
      items,
      hp,
      row.version,
      host,
      group,
      group && row.locked,
    );
  }
  async function touch() {
    await c.query(bumpSql + " select version from bumped", [owner]);
    row.version++;
  }
  return {
    uid,
    saved,
    p,
    owner,
    host,
    hp,
    group,
    row,
    foods,
    find,
    eligible,
    rests,
    view,
    touch,
    finishEdit,
  };
}
export async function dissolve(c: PoolClient, owner: string) {
  await c.query("delete from items where owner=$1 and uid<>$1", [owner]);
  await c.query("delete from members where owner=$1", [owner]);
  await c.query(
    "update carts set locked=false,room=null,expires=null,version=version+1 where owner=$1",
    [owner],
  );
  await c.query("delete from confirmations where uid=$1", [owner]);
}

export function cartSnapshot(
  items: Cart["items"],
  profile: Profile,
  version: number,
  host = true,
  group = false,
  locked = false,
): Cart {
  return {
    items,
    total: items.reduce((sum, x) => sum + x.price * x.quantity, 0),
    eta: Math.max(0, ...items.map((x) => x.eta)),
    budget: profile.budget,
    address: host ? profile.address + ", " + profile.city : profile.city,
    version,
    host,
    group,
    locked,
  };
}

// A menu read does not create carts, take checkout locks or change group state.
export async function catalogueContext(c: PoolClient, uid: string) {
  const {
    rows: [row],
  } = await c.query(
    `select p.data-'saved' as profile,h.data-'saved' as host
     from profiles p left join members m on m.uid=p.uid
     left join carts g on g.owner=m.owner and g.room=p.active_room and g.expires>now()
     left join profiles h on h.uid=g.owner
     where p.uid=$1 order by h.uid nulls last limit 1`,
    [uid],
  );
  check(row, "Unknown account.", 401);
  const p: Profile = row.profile,
    hp: Profile = row.host ?? p;
  const catalog = await new CatalogueRepository(c).load(hp, uid, "city");
  return {
    ...catalog,
    p,
    eligible: (d: Food) => allowed(d, p) && allowed(d, hp),
  };
}
