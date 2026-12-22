import { ChatCircleIcon } from '@phosphor-icons/react/dist/csr/ChatCircle';
import { CricketIcon } from '@phosphor-icons/react/dist/csr/Cricket';
import { ListNumbersIcon } from '@phosphor-icons/react/dist/csr/ListNumbers';
import { QuestionIcon } from '@phosphor-icons/react/dist/csr/Question';
import { TargetIcon } from '@phosphor-icons/react/dist/csr/Target';

const SECTIONS = [
  { id: 'live', label: 'Live', Icon: CricketIcon },
  { id: 'predict', label: 'Predict', Icon: TargetIcon },
  { id: 'chat', label: 'Chat', Icon: ChatCircleIcon },
  { id: 'ask', label: 'Ask', Icon: QuestionIcon },
  { id: 'card', label: 'Scorecard', Icon: ListNumbersIcon },
] as const;

export type Section = (typeof SECTIONS)[number]['id'];

/** Phones show one section at a time. A wide screen shows them all, so it hides this bar. */
export function SectionNav(props: { current: Section; onPick: (section: Section) => void }) {
  return (
    <nav aria-label="Match sections" className="section-nav">
      {SECTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-current={props.current === id}
          onClick={() => props.onPick(id)}
        >
          <Icon size={24} weight={props.current === id ? 'fill' : 'regular'} aria-hidden />
          {label}
        </button>
      ))}
    </nav>
  );
}
