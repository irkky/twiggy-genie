import type { PoolClient } from "pg";
import { allowed } from "../../domain/policies/dietary-policy";
import { check } from "../../domain/problem";
import type { Profile } from "../../../shared/types/profile";
import type { Cart } from "../../../shared/types/cart";
import type { Food } from "../../../shared/types/food";
import { CatalogueRepository } from "../../infrastructure/repositories/catalogue-repository";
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
  await c.query("insert into carts(owner) values ($1) on conflict do nothing", [
    uid,
  ]);
  const {
    rows: [shared],
  } = await c.query(
    "select carts.* from carts join members using(owner) where room=$1 and uid=$2 and expires>now() for update of carts",
    [u.active_room, uid],
  );
  const row: {
    owner: string;
    version: number;
    room: string | null;
    expires: Date;
    locked: boolean;
  } =
    shared ??
    (await c.query("select * from carts where owner=$1 for update", [uid]))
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
    const { rows } = await c.query(
      'select i.*,u.name,p.data from items i join "user" u on i.uid=u.id join profiles p on p.uid=i.uid where owner=$1 order by dish,i.uid',
      [owner],
    );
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
    return {
      items,
      total: items.reduce((a, d) => a + d.price * d.quantity, 0),
      eta: Math.max(0, ...items.map((x) => x.eta)),
      budget: hp.budget,
      address: host ? hp.address + ", " + hp.city : hp.city,
      version: row.version,
      host,
      group,
      locked: group && row.locked,
    };
  }
  async function touch() {
    await c.query("delete from confirmations where uid=$1", [owner]);
    await c.query("update carts set version=version+1 where owner=$1", [owner]);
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
