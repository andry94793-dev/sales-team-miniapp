// Ежедневно в 09:00 по Ташкенту (04:00 UTC) напоминает сотрудникам о проверке точек
import core from '../../lib/core.js';

export default async () => {
  const res = await core.runReminders();
  console.log('Напоминания:', JSON.stringify(res));
};

export const config = { schedule: '0 4 * * *' };
