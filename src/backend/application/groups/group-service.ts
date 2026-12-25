import {
  addressLabel,
  destination,
  savedSchema,
} from "../../../shared/schemas/saved";
import { transaction } from "../../infrastructure/database/transaction";
import { readHome } from "../cart/home";
import { context, dissolve } from "../cart/cart-session";
import { allowed } from "../../domain/policies/dietary-policy";
import { check } from "../../domain/problem";
import { profileSchema } from "../../../shared/schemas/profile";
export async function account(
  uid: string,
  action: "profile" | "create" | "join" | "leave" | "lock",
  body: Record<string, unknown>,
  includeCart = false,
) {
  return transaction(async (c) => {
    const {
      p,
      saved: stored,
      row,
      host,
      owner,
      group,
      touch,
      hp,
    } = await context(c, uid);
    if (action === "profile") {
      check(!group, "Finish or leave the group before changing your profile.");

      const data = body.destination
        ? profileSchema.parse({
            ...p,
            lat: undefined,
            lng: undefined,
            ...destination.parse(body.destination),
          })
        : profileSchema.parse(body);
      const saved = savedSchema.parse(stored ?? {});
      if (body.saveAs !== undefined)
        saved.addresses[addressLabel.parse(body.saveAs)] =
          destination.parse(data);
      const { rows } = await c.query(
        "select record from dishes join items on items.dish=dishes.id where owner=$1",
        [uid],
      );
      check(
        !rows.length ||
          (data.city === p.city && rows.every((x) => allowed(x.record, data))),
        "Clear incompatible cart items before changing this profile.",
      );
      await c.query("update profiles set data=$2 where uid=$1", [
        uid,
        { ...data, saved },
      ]);
      await touch();
      if (includeCart) return readHome(c, uid);
      return data;
    }
    if (action === "create") {
      check(!group, "You already have a group.");
      const code = crypto.randomUUID();
      await c.query(
        "update carts set room=$1,expires=now()+interval '2 hours',locked=false where owner=$2",
        [code, uid],
      );
      await touch();
      return { code };
    }
    if (action === "join") {
      check(!group, "Leave your current group first.");
      const {
        rows: [target],
      } = await c.query(
        "select * from carts where room=$1 and expires>now() and not locked for update",
        [body.code],
      );
      check(
        target && target.owner !== uid,
        "This link is invalid, expired or locked.",
      );
      const {
        rows: [other],
      } = await c.query("select data from profiles where uid=$1", [
        target.owner,
      ]);
      check(
        other.data.city === hp.city,
        "Choose " + other.data.city + " in your profile first.",
      );
      await c.query(
        "insert into members values($1,$2) on conflict do nothing",
        [target.owner, uid],
      );
      await c.query("update profiles set active_room=$1 where uid=$2", [
        body.code,
        uid,
      ]);
      await touch();
      return { ok: true };
    }
    check(group, "No active group.");
    if (action === "leave") {
      if (host) await dissolve(c, owner);
      else {
        check(!row.locked, "The host has locked this group.");
        await c.query("delete from items where owner=$1 and uid=$2", [
          owner,
          uid,
        ]);
        await c.query("delete from members where owner=$1 and uid=$2", [
          owner,
          uid,
        ]);
        await c.query("update profiles set active_room=null where uid=$1", [
          uid,
        ]);
      }
    } else {
      check(host && action === "lock", "Host only.", 403);
      await c.query("update carts set locked=not locked where owner=$1", [
        owner,
      ]);
    }
    await touch();
    return { ok: true };
  });
}
