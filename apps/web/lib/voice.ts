import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

// Both directions are the browser's own: it turns speech into words, and words into speech. Our
// server only ever sees the finished question.

/** The parts of speech recognition that we use. TypeScript does not know it yet. */
interface Recognizer {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type Maker = new () => Recognizer;

/** Chrome, Edge and Safari have one. Firefox does not. */
function recognition(): Maker | undefined {
  const browser = window as { SpeechRecognition?: Maker; webkitSpeechRecognition?: Maker };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const LANGUAGE = 'en-IN';
const PROBLEMS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked. Allow it next to the address of this page.',
  'audio-capture': 'No microphone found.',
  'no-speech': "Didn't hear anything. Tap the microphone and try again.",
};
const NO_ANSWER = "Your browser's speech service did not answer. Type your question instead.";

const never = () => () => undefined;

/** Ask out loud. Hands over the question once the fan stops talking, or taps again. */
export function useVoice(asked: (question: string) => void) {
  /** What has been heard so far. Null while nobody is listening. */
  const [words, setWords] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const listening = useRef<Recognizer | null>(null);
  const canListen = useSyncExternalStore(
    never,
    () => recognition() !== undefined,
    () => false,
  );

  useEffect(
    () => () => {
      // somebody who leaves the page did not mean to ask half a question
      if (listening.current) listening.current.onend = null;
      listening.current?.abort();
      if ('speechSynthesis' in window) speechSynthesis.cancel();
    },
    [],
  );

  const listen = () => {
    if (listening.current) return listening.current.stop();
    speak(''); // an iPhone only lets a page talk after a tap, so this one opens the door
    const recognizer = new (recognition()!)();
    listening.current = recognizer;
    let heard = '';
    let why: string | null = null;
    setWords('');
    setProblem(null);
    recognizer.lang = LANGUAGE;
    recognizer.interimResults = true;
    recognizer.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0]!.transcript).join('');
      setWords(heard);
    };
    recognizer.onerror = ({ error }) => (why = PROBLEMS[error] ?? NO_ANSWER);
    // always the last thing to happen, however it ended
    recognizer.onend = () => {
      listening.current = null;
      setWords(null);
      if (heard) asked(heard[0]!.toUpperCase() + heard.slice(1));
      else setProblem(why);
    };
    recognizer.start();
  };

  return { canListen, words, problem, listen };
}

/** Says something out loud, in place of whatever is being said. */
export function speak(text: string): void {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  // "142/3" is one hundred and forty-two for three
  const speech = new SpeechSynthesisUtterance(text.replace(/(\d+)\/(\d+)/g, '$1 for $2'));
  speech.lang = LANGUAGE;
  speechSynthesis.speak(speech);
}
