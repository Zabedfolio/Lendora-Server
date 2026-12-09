import { db } from '../db/index.js';
import { notifications } from '../db/schema.js';

export async function createNotification(client, { userId, type, message, link = null }) {
  const executor = client || db;
  const [created] = await executor
    .insert(notifications)
    .values({ userId, type, message, link })
    .returning();
  return created;
}
