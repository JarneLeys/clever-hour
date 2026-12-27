import { APP_NAME } from "../config/app";

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export const t = {
  locale: "en-US",
  loading: "Setting the clock…",
  nav: { today: "Today", settings: "Settings" },
  back: "Back",
  close: "Got it",
  home: {
    streak: days,
    streakLabel: (n: number, full: boolean) =>
      `Streak: ${days(n)}${full ? ". Today is a full day." : ""}`,
    done: "done",
    isNew: "New",
    soon: "Coming soon",
    play: (game: string) => `Play ${game}`,
    resume: (game: string) => `Continue ${game}`,
    fresh: "A new word is ready.",
    waiting: "Your game is waiting.",
    allDone: "All done for today.",
    next: (h: number, m: number) => `New set in ${h > 0 ? `${h} h ` : ""}${m} min`,
    addToHome: "To keep your progress, tap Share, then Add to Home Screen.",
    noSave: "This device blocks storage, so progress will be lost when you close the app.",
  },
  five: {
    progress: (n: number, max: number) => `Guess ${n} of ${max}`,
    dial: (n: number, max: number) => `${n} of ${max}`,
    solvedShort: (n: number) => `Solved in ${n}`,
    missedShort: "Not solved",
    short: "Five letters, please",
    unknown: "Not in the word list",
    enter: "Enter",
    erase: "Delete",
    praise: ["Unreal!", "Brilliant!", "Sharp!", "Nicely done!", "Got there!", "Just in time!"],
    solved: (n: number) => (n === 1 ? "Solved in one guess." : `Solved in ${n} guesses.`),
    lost: "Not this time.",
    answer: "The word was",
    toDial: "Back to today",
    marks: { hit: "right place", near: "wrong place", miss: "not in the word" },
    help: {
      open: "How to play",
      title: "How to play Five",
      intro: "Find the five-letter word in six guesses. Every guess has to be a real word.",
      hit: "A circle: right letter, right place.",
      near: "An arch: right letter, wrong place.",
      miss: "A dark square: not in the word.",
      note: "A letter can appear twice. Answers use American spelling, but British spelling is fine as a guess. Everyone gets the same word each day.",
    },
  },
  settings: {
    title: "Settings",
    theme: "Appearance",
    themes: { system: "System", light: "Light", dark: "Dark" },
    vibration: "Vibration",
    streakTitle: "How the streak works",
    streakText:
      "Finish at least one game to count a day. One missed day in any seven is forgiven. Finish everything and the day gets a star.",
    credits: "Credits",
    version: (v: string) => `${APP_NAME} ${v}`,
  },
  credits: {
    title: "Credits",
    words: "Word lists",
    wordsText:
      "Based on SCOWL, copyright 2000-2016 by Kevin Atkinson, through the wordlist-english package (MIT). Daily answers were picked by hand from that list.",
    font: "Typeface",
    fontText: "Gabarito, by Naipe Foundry, SIL Open Font License 1.1.",
    code: "Software",
    codeText: "Preact and Capacitor, both MIT License.",
  },
  error: { title: "Something went wrong", text: "Your progress is saved. Try opening the app again.", retry: "Try again" },
};
