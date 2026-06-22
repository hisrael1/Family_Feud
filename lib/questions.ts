import type { Question } from './types';

let n = 0;
const q = (text: string): Question => ({ id: `q_default_${n++}`, text });

export const DEFAULT_QUESTIONS: Question[] = [
  q('Name something Mom or Dad always says.'),
  q('Who is most likely to be late to dinner?'),
  q('Name the worst chore in this house.'),
  q('Name a food someone in this family refuses to eat.'),
  q('Where is the best place this family has been on vacation?'),
  q('Name something we always argue about in the car.'),
  q('What is the first thing someone does when they get home?'),
  q('Name a movie this whole family can agree to watch.'),
  q('Who has the messiest room?'),
  q('Name something that always disappears in this house.'),
  q('Name a snack that never lasts long here.'),
  q('What is our family most likely to do on a lazy Sunday?'),
];

export function freshQuestions(): Question[] {
  // clone with stable-ish ids per game
  return DEFAULT_QUESTIONS.map((qq, i) => ({ id: `q_${i}`, text: qq.text }));
}
