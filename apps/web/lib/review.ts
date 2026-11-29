/** Shapes and helpers for the admin tag-review queue. */

export type QueueItem = {
  question_id: string;
  text: string;
  q_no: string;
  part: string | null;
  marks: number | null;
  module_no: number | null;
  paper_year: number;
  exam_type: string;
  subject_id: string;
  subject_code: string;
  unit_id: string | null;
  topic_id: string | null;
  tag_method: string | null;
  tag_confidence: number | null;
};

export type TopicOption = { id: string; name: string };
export type UnitGroup = { unitId: string; unitNo: number; title: string; topics: TopicOption[] };

type UnitRow = {
  id: string;
  subject_id: string;
  unit_no: number;
  title: string;
  syllabus_topics: TopicOption[];
};

/** subject id -> its units (sorted) with topics (sorted by name). */
export function groupTopics(units: UnitRow[]): Record<string, UnitGroup[]> {
  const out: Record<string, UnitGroup[]> = {};
  for (const u of [...units].sort((a, b) => a.unit_no - b.unit_no)) {
    (out[u.subject_id] ??= []).push({
      unitId: u.id,
      unitNo: u.unit_no,
      title: u.title,
      topics: [...u.syllabus_topics].sort((a, b) => a.name.localeCompare(b.name)),
    });
  }
  return out;
}

export function questionLabel(item: QueueItem): string {
  return `${item.subject_code} · ${item.paper_year} ${item.exam_type} · Q${item.q_no}${item.part ?? ""}`;
}

export function guessLabel(item: QueueItem): string {
  if (item.tag_method === "unclassified" || !item.tag_method) return "No confident guess";
  const pct = item.tag_confidence == null ? "?" : `${Math.round(item.tag_confidence * 100)}%`;
  return `${item.tag_method}, ${pct} confident`;
}
