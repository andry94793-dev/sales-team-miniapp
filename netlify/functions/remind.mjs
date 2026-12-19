// Ежедневно в 09:00 по Ташкенту (04:00 UTC) напоминает сотрудникам о проверке точек
import core from '../../lib/core.js';

export default async () => {
  const res = await core.runReminders();
  console.log('Напоминания:', JSON.stringify(res));
  // По понедельникам — сводка посещений владельцам за прошлую неделю
  const digest = await core.runDigest().catch(e => ({ error: e.message }));
  console.log('Сводка:', JSON.stringify(digest));
};

export const config = { schedule: '0 4 * * *' };
