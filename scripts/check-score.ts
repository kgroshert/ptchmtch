/** Offline checks for the note score (Score page). */
import { noteScore, type NoteResult } from "../src/analysis";
import { done, expect } from "./check-util";

const r = (x: Partial<NoteResult>) => ({ cents: 0, inTune: 0, coverage: 1, status: "good", ...x }) as NoteResult;
expect("perfect note", noteScore(r({ cents: 0, inTune: 1 })) === 100, `${noteScore(r({ cents: 0, inTune: 1 }))}`);
expect("half off", noteScore(r({ cents: 50, inTune: 0, status: "close" })) === 31.25, `${noteScore(r({ cents: 50, inTune: 0, status: "close" }))}`);
expect("missed", noteScore(r({ status: "missed" })) === 0);

done("score");
