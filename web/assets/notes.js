const labels = {
  hi: {
    summary: "सारांश", decisions: "मुख्य निर्णय", actions: "करने वाले काम",
    owner: "ज़िम्मेदार व्यक्ति", due: "समय-सीमा", unassigned: "ज़िम्मेदार व्यक्ति तय नहीं",
    noDate: "समय-सीमा नहीं बताई गई", empty: "कोई जानकारी नहीं मिली", local: "आप", speaker: "वक्ता",
  },
  en: {
    summary: "Summary", decisions: "Key decisions", actions: "Action items",
    owner: "Owner", due: "Due", unassigned: "Unassigned", noDate: "Not stated",
    empty: "None found", local: "You", speaker: "Speaker",
  },
};

const hindi = {
  proposal: /कर सकते|सकती है|चाहें तो|प्रस्ताव|शायद/u,
  decision: /तय (?:किया|हुआ)|फ़ैसला|फैसला|निर्णय लिया|सहमति हुई/u,
  rejected: /तय नहीं|निर्णय नहीं|फैसला नहीं|फ़ैसला नहीं|नहीं भेज|नहीं करे|नहीं बन/u,
  correction: /^(?:रुकिए|रुको|दरअसल|नहीं[ ,।]|सुधार)|रद्द|वापस ल/u,
  action: /भेज(?:ेगा|ेगी|ेंगे| दूँगा| दूँगी| देंगे)|करे(?:गा|गी|ंगे)|बना(?:एगा|एगी|एँगे)|दूँ(?:गा|गी)|करनी है|करना है|करने हैं|देख लूँ/u,
  named: /^([\p{L}\p{M}]+)\s+/u,
  self: /^मैं(?:\s|$)/u,
  anonymous: /^(?:हम|मैं|यह|वह|उसे|इसे|रिपोर्ट|report|ईमेल|email|वीडियो|video|टीम|team)$/iu,
  due: /(?:सोमवार|मंगलवार|बुधवार|गुरुवार|बृहस्पतिवार|शुक्रवार|शनिवार|रविवार|आज|कल|परसों|अगले हफ़्ते|अगले हफ्ते|इस हफ़्ते|इस हफ्ते|[\d०-९]{1,2}\s+तारीख)(?:\s+(?:तक|को))?/u,
};

const english = {
  proposal: /\b(?:could|might|perhaps|suggest|proposal|what if)\b/iu,
  decision: /\b(?:decided|agreed|approved|confirmed|settled on)\b/iu,
  rejected: /\b(?:did not decide|didn't decide|did not agree|didn't agree|never agreed|won't|will not|do not need)\b/iu,
  correction: /^(?:actually|scratch that|correction|no[, ])|\b(?:cancelled|canceled|take that back)\b/iu,
  action: /\b(?:will|(?:i|we)['’]ll|need to|is responsible for|agreed to take)\b/iu,
  named: /^([\p{L}\p{M}][\p{L}\p{M}'’-]*)\s+(?:will|is responsible for)\b/iu,
  self: /^i(?:\s|['’])/iu,
  anonymous: /^(?:i|we|they|someone|anyone|team|the|he|she|it)$/iu,
  due: /\b(?:by|on|before)\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|tomorrow|today|next week|end of (?:the )?day|\d{1,2}(?:[/-]\d{1,2}){1,2})\b/iu,
};

function clauses(text, locale) {
  const sentences = text.match(/[^.!?।\n]+[.!?।]*/gu) || [];
  return sentences.flatMap((sentence) => locale === "en" && english.decision.test(sentence)
    ? sentence.split(/\s+(?=(?:[\p{L}\p{M}'’-]+\s+will|i['’]ll|we\s+(?:could|need to))\b)/iu) : [sentence]);
}

export function extractNotes(segments, language) {
  const rules = language === "hi" ? hindi : english;
  const decisions = [];
  const actions = [];
  const spoken = [];
  let last;

  for (const segment of [...segments].sort((a, b) => a.start - b.start)) {
    for (const phrase of clauses(segment.text, language)) {
      const text = phrase.trim();
      if (!text) continue;
      spoken.push(text);
      const rejected = rules.rejected.test(text);
      if (rules.correction.test(text) && last) {
        last.items.pop();
        last = null;
      }
      if (rejected || rules.proposal.test(text)) continue;
      const reference = { text, start: segment.start, sourceId: segment.sourceId };
      if (rules.decision.test(text)) {
        decisions.push(reference);
        last = { items: decisions };
      } else if (rules.action.test(text)) {
        const explicit = text.match(rules.named)?.[1];
        const owner = rules.self.test(text)
          ? segment.speaker === "local" ? labels[language].local
            : segment.speaker ? `${labels[language].speaker} ${segment.speaker}` : null
          : explicit && !rules.anonymous.test(explicit) ? explicit : null;
        actions.push({ ...reference, owner, due: text.match(rules.due)?.[0] || null });
        last = { items: actions };
      }
    }
  }
  const mainPoints = [...decisions.slice(0, 2), ...actions.slice(0, 1)].map(({ text }) => text);
  return { language, summary: [...new Set(mainPoints.length ? mainPoints : spoken.slice(0, 2))], decisions, actions };
}

export function timeText(seconds) {
  const total = Math.floor(seconds);
  return [Math.floor(total / 60), total % 60].map((part) => String(part).padStart(2, "0")).join(":");
}

export function renderNotes(container, notes, navigate) {
  const copy = labels[notes.language];
  container.lang = notes.language;
  const blocks = [];
  for (const key of ["summary", "decisions", "actions"]) {
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = copy[key];
    section.append(heading);
    const entries = notes[key];
    if (!entries.length) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = copy.empty;
      section.append(empty);
    } else {
      const list = document.createElement("ul");
      for (const entry of entries) {
        const item = document.createElement("li");
        if (key === "summary") {
          item.textContent = entry;
        } else {
          const time = document.createElement(navigate ? "button" : "time");
          time.className = "note-time";
          time.textContent = timeText(entry.start);
          if (navigate) {
            time.type = "button";
            time.addEventListener("click", () => navigate(entry.sourceId));
          } else {
            time.dateTime = `PT${entry.start}S`;
          }
          item.append(time, document.createTextNode(entry.text));
          if (key === "actions") {
            const details = document.createElement("span");
            details.className = "note-details";
            details.textContent = `${entry.owner ? `${copy.owner} · ${entry.owner}` : copy.unassigned} · ${entry.due ? `${copy.due} · ${entry.due}` : copy.noDate}`;
            item.append(details);
          }
        }
        list.append(item);
      }
      section.append(list);
    }
    blocks.push(section);
  }
  container.replaceChildren(...blocks);
}

export function notesMarkdown(notes) {
  const copy = labels[notes.language];
  const decisions = notes.decisions.map((item) => `- ${item.text} (${timeText(item.start)})`);
  const actions = notes.actions.map((item) =>
    `- ${item.text} (${timeText(item.start)}) — ${item.owner || copy.unassigned} · ${item.due || copy.noDate}`);
  return [
    `## ${copy.summary}`, ...notes.summary, "",
    `## ${copy.decisions}`, ...decisions, "",
    `## ${copy.actions}`, ...actions, "",
  ].join("\n");
}
