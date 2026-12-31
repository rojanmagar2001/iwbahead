:::predict
An outage has six engineers in a call. After 40 minutes, two have undone each other's changes and nobody has told customers. What was missing?
---
Someone in charge of the *response*, not the repair. They decide who does what, make sure only one change happens at a time, and see to it that customers hear something. It does not need to be the most senior person, and it should not be the one typing commands.
:::

## Roles

- The **incident lead** decides, assigns work and keeps the overview. They do not debug.
- The **operations** person makes changes, and is the only one who does.
- The **communications** person updates customers and managers, so nobody else is interrupted.
- The **scribe** writes a timeline.

In a small team, one person may hold several. Say it aloud: "I am leading this. Ana, you make the changes."

## The first ten minutes

1. **Confirm** it is real, and how many people it affects.
2. **Declare** it. A false alarm costs ten minutes. Waiting costs more.
3. **Open one channel** for all of it, and write there.
4. **Tell customers** what you know: "Checkout is failing for some customers. We are working on it. Next update at 14:30." Then keep to that time, even with no news.
5. **Stop the bleeding.** Undo the last change, switch over, turn off the feature.

Speak in facts with times: "14:12, error rate 40%, down from 90% after the rollback." If you are about to do something risky, say so and wait for a yes.

## On call that people can keep doing

Aim for at least six people in a rotation, a clear second contact, time off after a bad night, and pay for it. If someone is woken more than about twice a week, the work is to fix the alerts or the system.

## The postmortem

Write one within a few days: what happened, its effect, a timeline, why it happened, what helped, what will change. The [postmortem guide](guide:postmortem) has a template.

Keep it **blameless**. "Sam deleted the table" ends the discussion. "The production and test consoles look the same, and the delete command does not ask" starts one, and gives you two things to fix. The person did what made sense at the time. Find out *why* it made sense.

:::myth
Every incident has one root cause.
---
A bug was deployed, *and* the test did not catch it, *and* the alert was muted, *and* the rollback failed. Remove any one, and it might have been a non-event. "Five whys" is a good start, but it follows only one thread. Follow all of them.
:::

## Actions that get done

"Be more careful" is not an action. A good one has an owner, a date, and changes the system: "Refuse a production delete without a typed table name. Priya, 14 March."

Choose three that matter and finish them. Twenty in a list that nobody opens only shows that a meeting took place.

:::debate can it ever be blameless?
**Yes:** people who fear punishment hide mistakes, and you learn nothing. **Critics** say it can become an excuse for real carelessness, or for managers who never fund repairs.

Accountability can mean giving a full account and owning the repair. Someone who hides facts, or knowingly ignores safety again and again, is a different matter, and it is not handled in a postmortem. Where is that line where you work?
:::

:::try Run a drill
1. With two or three others, choose a scenario, such as "the database host is gone".
2. One person plays the system and answers questions. The others take the roles above.
3. Play for 20 minutes. Write the customer updates for real.
4. Spend 10 minutes on what was missing: a login, a phone number, a document. Fix those first.
:::

:::quiz
? What should the incident lead avoid?
- Asking the others what they see
+ Debugging the problem themselves
- Handing the lead to someone else
> The moment they go into detail, nobody has the overview.
? Which is the best action item?
- Everyone double-checks delete commands on production from now on. Whole team, today
+ Make production deletes ask for the table name. Priya, 14 March
- Look into better monitoring for the database. Operations, next quarter
> It changes the system, has an owner, and can be checked.
? You have no news, and promised an update at 14:30. At 14:30 you:
+ Say you are still working on it, and when the next update comes
- Wait until you know more, so that you do not repeat yourself
- Share your best guess at the cause, so that people see progress
> Silence makes people assume the worst, and fills your support inbox. A wrong guess has to be taken back.
? A postmortem asks what made a mistake possible, and does not look for someone to punish. Which one word describes this kind of postmortem?
= blameless
= blame-free
= blamefree
= no-blame
= no blame
= a blameless postmortem
= blameless postmortem
> People who fear punishment hide what happened, and then nobody can fix the system.
? It is 14:10. Checkout has failed for some customers since 14:02, and you do not know why. Write the first message to customers.
~ "Since 14:02, checkout is failing for some customers. We are working on it. Next update at 14:30."
> Key points: who is affected and how, no guess at the cause, and a time for the next update that you keep.
:::

