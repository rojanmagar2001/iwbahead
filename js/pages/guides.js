import { page, state, url } from '../context.js';
import { linkRows } from '../parts.js';

export function guides() {
  page(
    state.course.guidesPage.title,
    state.course.guidesPage.sum,
    linkRows(state.course.guides.map((g) => ({
      href: url('guide', g.id), title: g.title, text: `${g.sum} ${g.min} minutes.`,
    })), 'lines big-lines'),
  );
}
