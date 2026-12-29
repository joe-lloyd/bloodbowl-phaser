import { useLayoutEffect, useRef, useState } from "react";
import type { Cue } from "../../boundary/direction";

interface DialogueProps {
  disabled: boolean;
  respond: (index?: number) => void;
  answered: boolean;
  replies: Cue["answers"] | undefined;
  text: string;
  page: number;
  label: string;
  go: (target: number) => void;
}

function usePages({ text, page, answered }: DialogueProps) {
  const copy = useRef<HTMLParagraphElement>(null);
  const [last, setLast] = useState(0);
  const [cursor, setCursor] = useState({ page, answered, part: 0 });
  useLayoutEffect(() => {
    const node = copy.current;
    if (!node) return;
    function measure() {
      if (!node?.clientWidth) return;
      const end = Math.max(0, Math.round(node.scrollWidth / node.clientWidth) - 1);
      setLast(end);
      setCursor(old => {
        if (old.page !== page || old.answered !== answered) return { page, answered, part: 0 };
        return old.part > end ? { ...old, part: end } : old;
      });
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [text, page, answered]);
  function seek(part: number, target = page, reply = answered) {
    setCursor({ page: target, answered: reply, part });
  }
  const part = cursor.page === page && cursor.answered === answered ? Math.min(last, cursor.part) : 0;
  return { copy, part, last, seek };
}

export function Dialogue(props: DialogueProps) {
  const { disabled, replies, text, page, label, go, respond, answered } = props;
  const { copy, part, last, seek } = usePages(props);
  const more = part < last;
  function back() {
    if (part > 0) {
      seek(part - 1);
      return;
    }
    seek(Infinity, answered ? page : page - 1, false);
    if (answered) respond();
    else go(page - 1);
  }
  function next() {
    if (more) {
      seek(part + 1);
      return;
    }
    go(page + 1);
  }
  return <>
    <div className="cw-copy">
      <p ref={copy} aria-live="polite" style={{ translate: String(-100 * part) + "% 0" }}>{text}</p>
    </div>
    <div className="cw-controls">
      <button disabled={page === 0 && !answered && part === 0} onClick={back} aria-label="← Back">←<span> Back</span></button>
      {replies && !answered && !more ? replies.map(({ label: option }, i) =>
        <button key={i} data-pad-main="" data-long={option.length > 23} onClick={() => { respond(i); }}>{option}</button>)
        : <button data-pad-main="" disabled={disabled && !more} className="cw-primary" onClick={next}>{more ? "More" : label} →</button>}
    </div>
  </>;
}
