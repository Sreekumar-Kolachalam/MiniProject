/**
 * Rule-based answer-format guides (architecture §3.4): the question's command word and its
 * marks decide the structure. No AI: the same question always gets the same guide.
 */

export type CommandWord =
  | "define"
  | "differentiate"
  | "illustrate"
  | "numerical"
  | "note"
  | "list"
  | "explain";

export type Guide = { command: CommandWord; title: string; steps: string[] };

const RULES: [CommandWord, RegExp][] = [
  ["numerical", /\b(calculate|compute|estimate the|find the|determine the value|solve)\b|\d+\s*(kloc|loc|person[- ]months?)/i],
  ["differentiate", /\b(differentiate|distinguish|compare|contrast|difference between|versus|vs\.?)\b/i],
  ["note", /\b(write (a )?(short )?notes? on|short notes?|note on)\b/i],
  ["illustrate", /\b(illustrate|draw|sketch|with (a )?(neat )?(labell?ed )?diagram|diagram)\b/i],
  ["define", /\b(define|what is|what are|meaning of|definition)\b/i],
  ["list", /\b(list|enumerate|mention|state the|name the)\b/i],
];

/** The command word that decides the structure ("explain" when nothing else matches). */
export function commandWord(question: string): CommandWord {
  // "Define X and explain Y with a diagram" is a long answer: diagram/compare/numerical win over define.
  for (const [word, pattern] of RULES) if (pattern.test(question)) return word;
  return "explain";
}

export function guideFor(question: string, marks: number | null): Guide {
  const m = marks ?? 10;
  const word = commandWord(question);
  const short = m <= 4;
  switch (word) {
    case "define":
      return short
        ? { command: word, title: `Define (${m} marks)`, steps: ["One-line definition", "One example", "2–3 lines in total"] }
        : { command: word, title: `Define and explain (${m} marks)`, steps: ["Definition in your own words", "Key characteristics as 4–6 points", "A small example or diagram", "One-line conclusion"] };
    case "differentiate":
      return { command: word, title: `Differentiate (${m} marks)`, steps: [
        "One-line definition of each",
        `Comparison table with ${m >= 8 ? "6–8" : "4–5"} points (same rows for both)`,
        "One example of each",
        m >= 8 ? "Which to use when (conclusion)" : "One-line conclusion",
      ] };
    case "numerical":
      return { command: word, title: `Numerical (${m} marks)`, steps: [
        "Given: list the values with units", "Formula", "Substitution, step by step", "Answer with units, boxed",
      ] };
    case "note":
      return { command: word, title: `Short note (${m} marks)`, steps: [
        "Heading", "Definition", "4–6 key points", "Diagram or example if it helps",
      ] };
    case "list":
      return { command: word, title: `List (${m} marks)`, steps: [
        `${Math.max(3, Math.round(m / 2))}+ points, one line each`, "One line of explanation per point if marks allow",
      ] };
    case "illustrate":
      return { command: word, title: `Explain with a diagram (${m} marks)`, steps: [
        "Definition", "Neat, labelled diagram", "Explain each part/step of the diagram", "Example", "Conclusion",
      ] };
    default:
      return m >= 8
        ? { command: "explain", title: `Explain (${m} marks)`, steps: [
            "Introduction / definition", "6–8 points with sub-headings", "Diagram if the topic has one", "Example", "Conclusion",
          ] }
        : { command: "explain", title: `Explain (${m} marks)`, steps: ["Definition", "4–5 points", "One example"] };
  }
}
