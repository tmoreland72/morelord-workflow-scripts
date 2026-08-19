type JsonObject = Record<string, unknown>;

function objects(value: unknown): JsonObject[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonObject => typeof item === 'object' && item !== null)
    : [];
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function entitySection(title: string, value: unknown): string | null {
  const entries = objects(value);
  if (entries.length === 0) return null;
  const lines = entries.map((entry) => {
    const name = text(entry.name) ?? 'Unnamed';
    const description = text(entry.description);
    return description ? `- **${name}:** ${description}` : `- **${name}**`;
  });
  return `## ${title}\n\n${lines.join('\n')}`;
}

export function createProjectUpdate(options: {
  campaign: string;
  session: string;
  playedAt: string;
  wikiUrl: string;
  results: JsonObject;
}): string {
  const sections: string[] = [
    `# ${options.session}`,
    [
      `- **Campaign:** ${options.campaign}`,
      `- **Played:** ${options.playedAt}`,
      `- **Campaign wiki:** ${options.wikiUrl}`
    ].join('\n')
  ];

  const summary = text(options.results.summary);
  if (summary) sections.push(`## Session Summary\n\n${summary}`);

  const scenes = objects(options.results.scenes);
  if (scenes.length > 0) {
    const rendered = scenes.map((scene) => {
      const sceneTitle = text(scene.title) ?? 'Untitled scene';
      const description = text(scene.description);
      const events = Array.isArray(scene.key_events)
        ? scene.key_events.map(text).filter((item): item is string => item !== null)
        : [];
      return [
        `### ${sceneTitle}`,
        description,
        events.length > 0 ? events.map((event) => `- ${event}`).join('\n') : null
      ].filter((item): item is string => item !== null).join('\n\n');
    });
    sections.push(`## Scenes and Key Events\n\n${rendered.join('\n\n')}`);
  }

  for (const section of [
    entitySection('NPCs', options.results.npcs),
    entitySection('Locations', options.results.locations),
    entitySection('Items', options.results.items),
    entitySection('Spells', options.results.spells)
  ]) {
    if (section) sections.push(section);
  }

  const moments = objects(options.results.memorable_moments);
  if (moments.length > 0) {
    const rendered = moments.map((moment) => {
      const description = text(moment.description) ?? 'Unspecified moment';
      const speaker = text(moment.speaker);
      const context = text(moment.context);
      const label = speaker ? `**${speaker}:** ${description}` : description;
      return `- ${label}${context ? ` — *${context}*` : ''}`;
    });
    sections.push(`## Memorable Moments\n\n${rendered.join('\n')}`);
  }

  sections.push(
    '---\n\n*Generated from the GM Assistant analysis for use as a ChatGPT Project source.*'
  );
  return `${sections.join('\n\n')}\n`;
}
