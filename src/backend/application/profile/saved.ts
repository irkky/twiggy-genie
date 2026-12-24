import { z } from "zod";
import { transaction } from "../../infrastructure/database/transaction";
import { check } from "../../domain/problem";
import { addressLabel, savedSchema } from "../../../shared/schemas/saved";

const change = z.union([
  z.strictObject({ removeAddress: addressLabel }),
  z.strictObject({
    kind: z.enum(["dish", "restaurant"]),
    id: z.string().max(20),
    save: z.boolean(),
  }),
]);
export async function changeSaved(uid: string, body: unknown) {
  const action = change.parse(body);
  return transaction(async (c) => {
    const {
      rows: [row],
    } = await c.query(
      "select data->'saved' as saved from profiles where uid=$1 for no key update",
      [uid],
    );
    const saved = savedSchema.parse(row.saved ?? {});
    if ("removeAddress" in action) delete saved.addresses[action.removeAddress];
    else {
      const { kind, id, save } = action;
      saved.favourites = saved.favourites.filter(
        (f) => f.id !== id || f.kind !== kind,
      );
      if (save) {
        check(
          saved.favourites.length < 100,
          "Remove a favourite before adding another.",
        );
        const {
          rows: [item],
        } = await c.query(
          kind === "dish"
            ? "select d.record->>'name' as name,r.record->>'city' as city from dishes d join restaurants r on r.id=d.restaurant_id where d.id=$1"
            : "select record->>'name' as name,record->>'city' as city from restaurants where id=$1",
          [id],
        );
        check(item, "Unknown catalogue item.");
        saved.favourites.unshift({
          kind,
          id,
          name: item.name,
          city: item.city,
        });
      }
    }
    await c.query(
      "update profiles set data=jsonb_set(data,'{saved}',$2::jsonb) where uid=$1",
      [uid, saved],
    );
    return saved;
  });
}
