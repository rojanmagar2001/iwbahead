import { page, state, url } from '../context.js';
import { linkRows } from '../parts.js';

export function guides() {
  page(
    'Guides',
    'Step-by-step help for a job in front of you. Lessons explain why. Guides tell you what to type.',
    linkRows(state.course.guides.map((g) => ({
      href: url('guide', g.id), title: g.title, text: `${g.sum} ${g.min} minutes.`,
    })), 'lines big-lines'),
  );
}
