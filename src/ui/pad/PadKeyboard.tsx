import { useLayoutEffect, useRef, useState } from "react";
import { HudButton } from "../components/componentWarehouse/HudKit";
import { nameOf, startsWord, type TypedField, write } from "./fields";
import { PadGlyph } from "./PadGlyph";

const keys = (...rows: string[]) => rows.map((row) => row.split(" "));

const LETTERS = keys(
  "1 2 3 4 5 6 7 8 9 0", "q w e r t y u i o p", "a s d f g h j k l '", "z x c v b n m , . -"
);
const SYMBOLS = keys(
  "! ? & @ # % * + = /", "( ) [ ] : ; _ \" $ €", "á à â ä å æ ç é è ê", "ë í ï ñ ó ô ö ø ú ü"
);
const DIGITS = keys("1 2 3", "4 5 6", "7 8 9", "0");
const FIRST_KEY = "[data-first-key]";

type Page = "letters" | "symbols";

function useTyping(field: TypedField) {
  const [text, setText] = useState(field.value);
  const [capital, setCapital] = useState(startsWord(field, field.value));
  const change = (next: string) => {
    const written = write(field, next);
    setText(written);
    setCapital(startsWord(field, written));
  };
  return { text, capital, setCapital, change };
}

type Typing = ReturnType<typeof useTyping>;

function Keys({ rows, typing }: { rows: readonly string[][]; typing: Typing }) {
  const { text, capital, change } = typing;
  return rows.flatMap((row, line) =>
    row.map((letter, column) => {
      const key = capital ? letter.toUpperCase() : letter;
      return (
        <HudButton
          key={letter}
          data-first-key={line === 1 && column === 0 ? "" : undefined}
          className="!px-0 !normal-case"
          onClick={() => { change(text + key); }}
        >
          {key}
        </HudButton>
      );
    })
  );
}

function LetterActions({ typing, page, setPage }: {
  typing: Typing;
  page: Page;
  setPage: (page: Page) => void;
}) {
  const { text, capital, setCapital, change } = typing;
  return (
    <>
      <HudButton
        aria-pressed={capital}
        variant={capital ? "selected" : "secondary"}
        onClick={() => { setCapital(!capital); }}
      >
        Shift
      </HudButton>
      <HudButton onClick={() => { setPage(page === "letters" ? "symbols" : "letters"); }}>
        {page === "letters" ? "!?é" : "abc"}
      </HudButton>
      <HudButton data-pad-key="space" className="flex-1" onClick={() => { change(`${text} `); }}>
        <PadGlyph name="y" /> Space
      </HudButton>
    </>
  );
}

function enter(field: TypedField): void {
  field.dispatchEvent(
    new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  );
}

export function PadKeyboard({ field, onClose }: { field: TypedField; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [page, setPage] = useState<Page>("letters");
  const typing = useTyping(field);
  const { text, change } = typing;
  const digits = field.type === "number";
  const letters = page === "letters" ? LETTERS : SYMBOLS;
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    node.querySelector<HTMLElement>(FIRST_KEY)?.focus();
    return () => {
      node.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={`Type ${nameOf(field)}`}
      data-testid="pad-keyboard"
      className="pad-keyboard"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <p className="pad-keyboard-name">{nameOf(field)}</p>
      <output className="pad-keyboard-text">
        {field.type === "password" ? "•".repeat(text.length) : text}
      </output>
      <div className="pad-keys" data-digits={digits ? "" : undefined}>
        <Keys rows={digits ? DIGITS : letters} typing={typing} />
      </div>
      <div className="pad-keyboard-actions">
        {!digits && <LetterActions typing={typing} page={page} setPage={setPage} />}
        <HudButton data-pad-key="delete" onClick={() => { change(text.slice(0, -1)); }}>
          <PadGlyph name="x" /> Delete
        </HudButton>
        <HudButton data-pad-key="clear" onClick={() => { change(""); }}>Clear</HudButton>
        <HudButton
          data-pad-key="done"
          variant="primary"
          onClick={() => {
            onClose();
            enter(field);
          }}
        >
          <PadGlyph name="menu" /> Done
        </HudButton>
      </div>
    </dialog>
  );
}
