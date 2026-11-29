import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { serveCleaningHours } from '../../shared/cleaningHoursAccess.js';

export default async function(req: Request): Promise<Response> {
  try {
    if (req.method !== 'POST') return Response.json({ error: 'Method not allowed' }, { status: 405 });
    return await serveCleaningHours(createClientFromRequest(req), req);
  } catch (error) {
    console.error('[cleaningHoursAccess]', error?.status || error?.message);
    return Response.json({ error: 'לא ניתן היה לגשת לנתוני שעות הניקיון' }, { status: 500 });
  }
}