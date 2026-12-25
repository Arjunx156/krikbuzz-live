import { surname } from './feed';
import type { MatchState } from './store';

/**
 * Questions worth asking right now. The server answers every one of these from code, so they are
 * quick and never use up a model. They only change when something happens, not with every ball.
 */
export function questionsFor({ balls, cards }: MatchState): string[] {
  const last = balls.at(-1);
  const card = cards.at(-1);
  if (!last || !card) return [];
  const lastOut = card.fallOfWickets.at(-1)?.player;
  const [best] = card.batting.filter(({ out }) => !out).sort((a, b) => b.runs - a.runs);
  return [
    last.score.target === null ? 'What is the projected score?' : 'How many do they need?',
    lastOut && `How did ${surname(lastOut)} get out?`,
    'What happened last over?',
    best && `How is ${surname(best.name)} doing?`,
    'What did I miss?',
    'Who is the top scorer?',
  ].filter((question) => question !== undefined);
}
