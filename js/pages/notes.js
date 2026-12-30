// Everything the reader wrote under a lesson.
import { esc } from '../dom.js';
import { page, savedId, state, url } from '../context.js';
import * as store from '../store.js';

export function notes() {
  const list = state.course.lessons
    .map((lesson) => ({ lesson, text: store.note(savedId(lesson)) })).filter((n) => n.text);
  const rows = list.map(({ lesson, text }) => `<li><h2><a href="${url('lesson', lesson.id)}">${lesson.title}</a></h2>
    <p class="note">${esc(text.trim())}</p>
    <a href="${url('lesson', lesson.id, 'your-notes')}">Edit<span class="sr"> the note for ${lesson.title}</span></a></li>`);
  page('Notes', 'What you wrote, in the order of the lessons.', list.length
    ? `<ul class="notes">${rows.join('')}</ul>`
    : `<h2>No notes yet</h2><p>Every lesson has a place for notes near the end. What you write there is
      listed here, and search finds it.</p><p><a class="btn" href="${url()}">Go to all lessons</a></p>`);
}
