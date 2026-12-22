-- Sample people for `npm run demo`. Everyone here is made up.
-- demo/supabase.ts fills in :user_id and today's date.

insert into contacts (user_id, full_name, nickname, relation_type, intimacy_level, default_channel, default_auto_policy, tags, notes)
values
  (:user_id, 'Maya Fernandes', 'Mimi', 'FAMILY', 10, 'WHATSAPP', 'ALWAYS_REVIEW', '{family}', 'Sister. Took up pottery this year.'),
  (:user_id, 'Noor Haddad', null, 'PARTNER', 10, 'WHATSAPP', 'ALWAYS_REVIEW', '{family}', null),
  (:user_id, 'Daniel Okafor', 'Dan', 'FRIEND', 8, 'WHATSAPP', 'ALWAYS_REVIEW', '{university}', 'Flatmate from university. Just bought a house.'),
  (:user_id, 'Priya Nair', null, 'FRIEND', 7, 'INSTAGRAM', 'ALWAYS_REVIEW', '{running}', 'Training for a first marathon.'),
  (:user_id, 'Lucía Romero', null, 'FRIEND', 6, 'WHATSAPP', 'AUTO_SEND_LOW_RISK', '{running}', null),
  (:user_id, 'Tom Becker', null, 'WORK', 4, 'EMAIL', 'ALWAYS_REVIEW', '{work}', 'Leads the platform team now.'),
  (:user_id, 'Samuel Green', null, 'NETWORK', 3, 'EMAIL', 'ALWAYS_REVIEW', '{conference}', 'Met at a design conference. Asked for a book list.'),
  (:user_id, 'Aiko Tanaka', null, 'NETWORK', 2, 'EMAIL', 'ALWAYS_REVIEW', '{conference}', 'Moved to a new company in Osaka.');

-- days_ago, not a fixed date, so the same people are overdue whenever this runs.
insert into interaction_logs (contact_id, interaction_type, platform, summary, interaction_date)
select c.id, l.type, l.platform, l.summary, now() - l.days_ago * interval '1 day' - interval '2 hours'
from (values
  ('Maya Fernandes', 'CALL', 'PHONE', 'Caught up about the pottery class.', 9),
  ('Maya Fernandes', 'MEETING', 'IN_PERSON', 'Sunday lunch.', 20),
  ('Noor Haddad', 'MEETING', 'IN_PERSON', 'Dinner.', 1),
  ('Daniel Okafor', 'MESSAGE_RECEIVED', 'WHATSAPP', 'Got the keys to the new house!', 25),
  ('Daniel Okafor', 'VIDEO_CALL', 'VIDEO', 'Talked through the move.', 41),
  ('Priya Nair', 'MESSAGE_SENT', 'INSTAGRAM', 'Asked how the long run went.', 19),
  ('Lucía Romero', 'MEETING', 'IN_PERSON', 'Morning run by the river.', 4),
  ('Tom Becker', 'MEETING', 'IN_PERSON', 'Coffee after the team meeting.', 12),
  ('Aiko Tanaka', 'MESSAGE_RECEIVED', 'EMAIL', 'Shared news about the new job.', 70)
) as l(person, type, platform, summary, days_ago)
join contacts c on c.full_name = l.person;

update contacts c
set last_interaction_date = (select max(l.interaction_date) from interaction_logs l where l.contact_id = c.id);

insert into events (contact_id, event_type, event_name, event_date, original_year, recurrence_rule, significance_level)
select c.id, e.type, e.name, current_date + e.in_days, e.since, e.repeats, e.significance
from (values
  ('Maya Fernandes', 'BIRTHDAY', null, 3, 1994, 'YEARLY', 'MEDIUM'),
  ('Daniel Okafor', 'HOUSE_WARMING', 'House-warming party', 6, null, 'ONCE', 'MEDIUM'),
  ('Lucía Romero', 'ANNIVERSARY', 'Wedding anniversary', 12, 2019, 'YEARLY', 'MEDIUM'),
  ('Tom Becker', 'PROMOTION', 'First day as team lead', 1, null, 'ONCE', 'HIGH'),
  ('Priya Nair', 'CUSTOM', 'First marathon', 24, null, 'ONCE', 'HIGH'),
  ('Aiko Tanaka', 'BIRTHDAY', null, 40, null, 'YEARLY', 'LOW')
) as e(person, type, name, in_days, since, repeats, significance)
join contacts c on c.full_name = e.person;

insert into message_queue (contact_id, event_id, status, platform_used, scheduled_send_time, ai_model_used, generated_content, ai_rationale)
select c.id, e.id, d.status, c.default_channel, e.event_date, 'demo-sample', d.content, d.rationale
from (values
  ('Maya Fernandes', 'WAITING_FOR_REVIEW',
   'Happy birthday, Mimi! I hope the day is full of cake and good clay. Lunch on Sunday, my treat?',
   'Written for the demo. Uses the nickname and the pottery note, and stays warm because Maya is family.'),
  ('Tom Becker', 'WAITING_FOR_REVIEW',
   'Congratulations on your first day as team lead, Tom! Well deserved. Coffee this week?',
   'Written for the demo. Short and friendly, to suit someone from work.'),
  ('Daniel Okafor', 'APPROVED_WAITING',
   'Dan, congratulations on the new place! I will bring the snacks on the day. Anything else you need?',
   'Written for the demo. Casual, because Daniel is a close friend.')
) as d(person, status, content, rationale)
join contacts c on c.full_name = d.person
join events e on e.contact_id = c.id;
