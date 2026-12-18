import DailyTokenCounter from "../models/DailyTokenCounter.js";
import { kolkataDateKey } from "../utils/kolkataDate.js";

export async function allocateDailyToken(shopId, now = new Date(), session) {
  const dateKey = kolkataDateKey(now);
  await DailyTokenCounter.init();
  const counter = await DailyTokenCounter.findOneAndUpdate(
    { shop: shopId, dateKey },
    { $setOnInsert: { sequence: 0 }, $inc: { sequence: 1 } },
    { upsert: true, new: true, setDefaultsOnInsert: true, session, runValidators: true }
  );
  return { dailyToken: counter.sequence, dailyTokenDate: dateKey };
}
