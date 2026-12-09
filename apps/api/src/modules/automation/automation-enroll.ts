// Adding one contact to a running automation: a participant row plus the first ("begin") steps.
// Used by the list/segment sync worker and by lead events ("when a lead becomes Hot", …).
import { v4 as uuidv4 } from 'uuid';
import { db } from '../../config/database.js';

export function calculateScheduleDate(intervalNumber: number, intervalUnit: string): Date {
  const now = new Date();
  switch (intervalUnit) {
    case 'minutes': return new Date(now.getTime() + intervalNumber * 60 * 1000);
    case 'hours': return new Date(now.getTime() + intervalNumber * 60 * 60 * 1000);
    case 'days': return new Date(now.getTime() + intervalNumber * 24 * 60 * 60 * 1000);
    case 'weeks': return new Date(now.getTime() + intervalNumber * 7 * 24 * 60 * 60 * 1000);
    case 'months': {
      const d = new Date(now);
      d.setMonth(d.getMonth() + intervalNumber);
      return d;
    }
    default: return now;
  }
}

/** Enrols a contact once per automation. Returns false if they were already in it (in any state). */
export async function enrollContact(campaignId: string, contactId: string, beginActivities?: Array<{ id: string; interval_number: number; interval_unit: string }>): Promise<boolean> {
  const begins = beginActivities ?? await db('automation_activities').where({ campaign_id: campaignId, trigger_type: 'begin' });
  return db.transaction(async (trx) => {
    const existing = await trx('automation_participants').where({ campaign_id: campaignId, contact_id: contactId }).first();
    if (existing) return false;
    const participantId = uuidv4();
    await trx('automation_participants').insert({
      id: participantId,
      campaign_id: campaignId,
      contact_id: contactId,
      state: 'running',
      entered_at: new Date(),
    });
    for (const activity of begins) {
      await trx('automation_traces').insert({
        id: uuidv4(),
        participant_id: participantId,
        activity_id: activity.id,
        state: 'scheduled',
        schedule_date: calculateScheduleDate(activity.interval_number, activity.interval_unit),
      });
    }
    return true;
  });
}
