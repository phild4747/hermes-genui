// A tap that did not reach the chat says where it went. Most buttons (a list row, a card's action, a tile, a form's
// Send) fire send and forget the answer, so when the chat was busy, the message was long, or the board's chat was
// not on screen, the text quietly landed in the composer — or nowhere — and the tap looked dead. The board now
// shows the same words the follow-up strip uses ("In the composer — press Send.") for a few seconds.
// A double tap on the same button sends once.
//   send("Plan day 2") → "drafted" → the note "In the composer — press Send."; → "sent" → no note
//   send(text, { force: true }) → no note: the follow-up strip and a table's selection say it themselves
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { BlockActions, SENT_WORDS, type Actions, type SendOptions, type SendResult } from "./actions";

// How long the note stays, and how soon the same text counts as a second tap of the same press.
const NOTE_MS = 6000;
const REPEAT_MS = 1200;

// The answers worth saying: the text is not in the chat. "sent" is visible already; "nowhere" means no app around.
const SPOKEN = new Set<SendResult>(["drafted", "blocked", "failed", "closed"]);

export function SpokenActions({ value, children }: { value: Actions; children: ReactNode }) {
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const last = useRef<{ text: string; at: number; answer: Promise<SendResult> } | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const inner = value.send;
  const send = useCallback((text: string, opts?: SendOptions): Promise<SendResult> => {
    const now = Date.now();
    const before = last.current;
    if (before && before.text === text && now - before.at < REPEAT_MS) return before.answer;
    const answer = inner(text, opts).then((where) => {
      if (!opts?.force && SPOKEN.has(where)) {
        setSaid(SENT_WORDS[where]);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setSaid(null), NOTE_MS);
      }
      return where;
    });
    last.current = { text, at: now, answer };
    return answer;
  }, [inner]);

  const spoken = useMemo(() => ({ ...value, send }), [value, send]);
  return (
    <BlockActions.Provider value={spoken}>
      {children}
      {said && <div className="hb-send-note" role="status">{said}</div>}
    </BlockActions.Provider>
  );
}
