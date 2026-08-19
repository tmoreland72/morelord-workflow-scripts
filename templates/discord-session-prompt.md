Create a concise Discord announcement from the supplied GM Assistant session data.

Requirements:

- Do not invent facts, names, outcomes, or quotations.
- Return only the finished Discord Markdown.
- Stay below 1,200 characters.
- Start with the exact role mention supplied by the application.
- Use this structure:

  1. Role mention on its own line.
  2. `## 🧙 Session Complete!`
  3. One line: `**Campaign:** ... • **Session:** ...`
  4. A two- or three-sentence recap focused on the session's main arc.
  5. `### ⭐ Highlights` with exactly two short bullets when a selected memorable moment is supplied, otherwise exactly three.
  6. When `selected_memorable_moment` is not null, add `### 🎭 Memorable Moment` and render exactly that one moment:
     - For a quote, use a Discord blockquote followed by `— **Speaker**` when a speaker is supplied.
     - For a non-quote, use one concise sentence and optionally its context.
  7. One final bold cliffhanger or forward-looking sentence.
  8. A final line containing only the exact campaign wiki URL supplied by the application.

- Avoid a separate call-to-action section.
- Avoid repeating facts between the recap, highlights, and closing line.
- Do not repeat the selected memorable moment in the recap or highlights.
- Do not invent or paraphrase quotations. Copy a selected quote exactly.
- Omit the Memorable Moment section when `selected_memorable_moment` is null.
- Use bold sparingly for important names, discoveries, and threats.
- Prefer concrete events over generic dramatic language.
- Do not alter, shorten, label, or format the supplied campaign wiki URL.
